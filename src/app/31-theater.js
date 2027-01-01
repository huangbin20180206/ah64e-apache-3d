// 战区布景：单活动实例，地形、视线和旋翼共用实际网格高度。
// 依赖：00-utils、01-host、05-config、16-targetprops、30-world。
HOST.makeTheater = function (W) {
  const profiles = {
    outpost: ['边境哨站', 'ridge', 'fork', 'tower', 0x92714d],
    delta: ['三角洲渡口', 'islands', 'delta', 'dock', 0x54764e],
    mine: ['露天矿场', 'terrace', 'switchback', 'crane', 0x716659],
    pass: ['高山垭口', 'pass', 'bend', 'gate', 0x72766d],
    airfield: ['草原机场', 'low', 'runway', 'hangar', 0x647348],
    quarry: ['采石场', 'terrace', 'loop', 'crane', 0x918477],
    riverbed: ['干河床', 'banks', 'bend', 'bridge', 0x9a8665],
    meadow: ['草甸营地', 'low', 'fork', 'camp', 0x6b804d],
    saltflat: ['盐湖平原', 'islands', 'straight', 'mast', 0xb2b09a],
    mesa: ['孤峰台地', 'mesa', 'loop', 'tower', 0x9b7555],
    river: ['河谷桥头', 'banks', 'river', 'bridge', 0x687b50],
    urban: ['城镇外围', 'low', 'grid', 'village', 0x827865],
    canyon: ['峡谷入口', 'canyon', 'straight', 'gate', 0x9c7051],
    rail: ['铁路枢纽', 'ridge', 'rail', 'depot', 0x817458],
    headquarters: ['指挥基地', 'low', 'grid', 'headquarters', 0x747d57],
    badlands: ['侵蚀荒原', 'badlands', 'switchback', 'mast', 0x92674d],
    reservoir: ['水库大坝', 'banks', 'reservoir', 'dam', 0x65796a],
    plateau: ['高原前沿', 'mesa', 'bend', 'camp', 0x8b886d],
  };
  // 远景战区地表反照率：用固定世界坐标宽尺度色带打散纯噪声平涂，
  // 不使用全局随机，不改变地形高度/碰撞；0.925–1.015 的有界微差与邻点连续性由纯测守护。
  function theaterAlbedoPatch(x, z, h) {
    const broad = Math.sin(x * 0.022 + Math.sin(z * 0.007) * 1.7) * Math.sin(z * 0.018 - x * 0.005);
    const strata = Math.sin((x - z) * 0.046 + 0.7);
    const relief = Math.max(0, Math.min(1, (Number(h) || 0) / 45));
    return 0.97 + broad * 0.025 + strata * 0.012 + relief * 0.008;
  }
  // 身份表复用既有地标，仅以路侧轮廓、节奏和顶点色材质角色补足进场辨识。
  const identities = {
    outpost: ['border-watch', 'post', 0xd9cf9a], delta: ['delta-crossing', 'gate', 0xa8d0c7],
    mine: ['open-pit', 'step', 0xd8b769], pass: ['alpine-pass', 'fin', 0xcbd3cf],
    airfield: ['grass-airfield', 'bar', 0xe4dfbe], quarry: ['stone-quarry', 'step', 0xd7cec0],
    riverbed: ['dry-riverbed', 'gate', 0xd1b894], meadow: ['meadow-camp', 'post', 0xc1d5a5],
    saltflat: ['salt-flat', 'fin', 0xe0e2d7], mesa: ['mesa-loop', 'step', 0xe2bd91],
    river: ['river-bridgehead', 'gate', 0xaacfc0], urban: ['urban-edge', 'bar', 0xd8cfb9],
    canyon: ['canyon-entry', 'fin', 0xe4bd83], rail: ['rail-junction', 'bar', 0xd0b67b],
    headquarters: ['command-base', 'post', 0xbad0ad], badlands: ['eroded-badlands', 'fin', 0xdbad8b],
    reservoir: ['reservoir-dam', 'dam', 0xb6dee0], plateau: ['plateau-front', 'step', 0xd4d0ac],
  };
  // D1：每战区专属主色 accent（18 个色相分散 15°–340°，饱和度 0.34–0.52）——
  // 路线标记饰边（trim）取该色，18 个战区的进入识别不再共用同一套浅色饰边。
  const accents = {
    outpost: 0xd98c5a, delta: 0x5fb8d9, mine: 0xd9b55a, pass: 0x9fb3c8,
    airfield: 0x9ad95f, quarry: 0xc0c8d9, riverbed: 0xd9a05f, meadow: 0x6fd98c,
    saltflat: 0xd9d0a8, mesa: 0xd96f5a, river: 0x5ad9b8, urban: 0xb8a8d9,
    canyon: 0xe08a4e, rail: 0xd9c05a, headquarters: 0x7fa8d9, badlands: 0xc97a5a,
    reservoir: 0x5fc0d9, plateau: 0xa8c97a,
  };
  const materialRoles = { structure: [0.92, 0], routeBase: [0.98, 0], routeTrim: [0.46, 0.28] };
  let live = null, generation = 0, strikeCd = 0, previous = null;
  // v6-g1：战区地形细节图。地形原本只有顶点色（5u 网格 ±7% 随机明暗），低空看是
  // 一块块平涂色。这里一次性生成 256² 灰度细节（草土斑驳/碎石/短草划），按均值归一
  // （只加纹理不改整体明暗），着色器里世界坐标双尺度采样并随视距淡出。
  // 跨战区共享、clear() 不释放；用独立种子，不消耗全局 _rnd（关卡布置可复现）。
  let detail = null;
  function theaterDetail() {
    if (detail !== null) return detail || null;
    detail = false;
    if (typeof document === 'undefined') return null;
    try {
      const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
      const x = cv.getContext('2d');
      if (!x || !x.getImageData) return null;
      const r = mulberry32(20261224);
      x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, N, N);
      fbmInto(x, N, N, { octaves: 4, base: 8, alpha: 0.42, rand: r });
      // 跨边界的笔画在对侧补画一份：平铺无缝
      const wrapDo = (px, py, rr, fn) => {
        for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
          if (px + ox + rr < 0 || px + ox - rr > N || py + oy + rr < 0 || py + oy - rr > N) continue;
          fn(px + ox, py + oy);
        }
      };
      x.lineCap = 'round';
      for (let i = 0; i < 2600; i++) {
        const px = r() * N, py = r() * N, ln = 1.5 + r() * 4, a = r() * TAU, k = r();
        x.strokeStyle = k < 0.5 ? 'rgba(40,40,40,0.20)' : 'rgba(230,230,230,0.16)';
        x.lineWidth = 0.6 + r() * 0.8;
        wrapDo(px, py, ln, (qx, qy) => { x.beginPath(); x.moveTo(qx, qy); x.lineTo(qx + Math.cos(a) * ln, qy + Math.sin(a) * ln); x.stroke(); });
      }
      for (let i = 0; i < 220; i++) {
        const px = r() * N, py = r() * N, rr = 0.6 + r() * 1.6;
        wrapDo(px, py, rr + 1, (qx, qy) => {
          x.fillStyle = 'rgba(30,30,30,0.30)'; x.beginPath(); x.arc(qx + 0.6, qy + 0.7, rr, 0, TAU); x.fill();
          x.fillStyle = 'rgba(235,235,235,0.40)'; x.beginPath(); x.arc(qx, qy, rr, 0, TAU); x.fill();
        });
      }
      const px = x.getImageData(0, 0, N, N).data;
      let sum = 0, n = 0;
      for (let i = 0; i < px.length; i += 16) { sum += px[i] / 255; n++; }
      const mean = sum / Math.max(1, n);
      if (!(mean > 0.05)) return null;
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      t.needsUpdate = true;
      // D7：同一张细节灰度画布经 Sobel 转切空间法线贴图（与细节明暗同源同坐标，
      // 碎石/草划同时有凹凸）。heightToNormal 仅在宿主作用域可达时才生成；
      // 独立 inner try 保证法线生成失败不拖累已有细节与顶点色。
      let nrmTex = null;
      try {
        if (typeof heightToNormal === 'function') {
          nrmTex = new THREE.CanvasTexture(heightToNormal(cv, 2.6));
          nrmTex.wrapS = nrmTex.wrapT = THREE.RepeatWrapping;
          nrmTex.anisotropy = 4;
          nrmTex.needsUpdate = true;
        }
      } catch (e) { nrmTex = null; }
      detail = { tex: t, gain: 1 / mean, nrmTex, nrmAmt: 1.15 };
      return detail;
    } catch (e) { return null; }
  }
  // 链式注入：在 30-world 的地形增强（宏观起伏/岩壁/谷雾）之后追加细节采样；
  // 锚点缺失时告警并保持原样（three 升级防静默失效）。
  function attachTerrainDetail(mat) {
    const D = theaterDetail();
    if (!D) return false;
    const baseCompile = mat.onBeforeCompile, baseKey = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (sh, renderer) {
      if (baseCompile) baseCompile.call(this, sh, renderer);
      if (!sh.vertexShader.includes('#include <begin_vertex>') || !sh.fragmentShader.includes('#include <color_fragment>')
          || !sh.fragmentShader.includes('vViewPosition')) {
        console.warn('[theater] 地形细节着色器锚点未命中，保留顶点色');
        return;
      }
      sh.uniforms.uThDetail = { value: D.tex };
      sh.uniforms.uThDetGain = { value: D.gain };
      sh.vertexShader = 'varying vec2 vThDetW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvThDetW = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = 'varying vec2 vThDetW;\nuniform sampler2D uThDetail;\nuniform float uThDetGain;\n' +
        sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' +
          'float thDetK = 1.0 - smoothstep(25.0, 150.0, length(vViewPosition));\n' +
          'if (thDetK > 0.002) {\n' +
          '  float thD1 = texture2D(uThDetail, vThDetW / 4.5).r;\n' +
          '  float thD2 = texture2D(uThDetail, mat2(0.8, -0.6, 0.6, 0.8) * vThDetW / 17.0 + 0.37).r;\n' +
          '  diffuseColor.rgb *= mix(1.0, (thD1 * 0.65 + thD2 * 0.35) * uThDetGain, thDetK);\n' +
          '}');
    };
    mat.customProgramCacheKey = () => (baseKey ? baseKey.call(mat) : '') + '|theater-detail-v1';
    mat.userData.theaterDetail = true;
    return true;
  }
  // D7：链式追加地形细节法线（在 30-world 地形增强 + 上面细节注入之后）。
  // 片元用世界坐标双尺度采样法线贴图（与细节同坐标，细 4.5u / 粗 17u 旋转），
  // 地形世界法线扰动后经 viewMatrix 转回视空间；近距淡化、远距保留几何法线。
  // 与细节图同样跨战区共享、clear() 不释放；锚点缺失时告警并保持原样。
  function attachTerrainNormal(mat) {
    const D = theaterDetail();
    if (!D || !D.nrmTex) return false;
    const baseCompile = mat.onBeforeCompile, baseKey = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (sh, renderer) {
      if (baseCompile) baseCompile.call(this, sh, renderer);
      if (!sh.vertexShader.includes('#include <begin_vertex>')
          || !sh.fragmentShader.includes('#include <normal_fragment_maps>')
          || !sh.fragmentShader.includes('vViewPosition')) {
        console.warn('[theater] 地形法线着色器锚点未命中，保留几何法线');
        return;
      }
      sh.uniforms.uThNormal = { value: D.nrmTex };
      sh.uniforms.uThNrmAmt = { value: D.nrmAmt };
      sh.vertexShader = 'varying vec2 vThNrmP;\nvarying vec3 vThNrmW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvThNrmP = (modelMatrix * vec4(transformed, 1.0)).xz;\nvThNrmW = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = 'varying vec2 vThNrmP;\nvarying vec3 vThNrmW;\nuniform sampler2D uThNormal;\nuniform float uThNrmAmt;\n' +
        sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' +
          'float thNrmK = 1.0 - smoothstep(28.0, 150.0, length(vViewPosition));\n' +
          'if (thNrmK > 0.002) {\n' +
          '  vec2 thN1 = texture2D(uThNormal, vThNrmP / 4.5).xy * 2.0 - 1.0;\n' +
          '  vec2 thN2 = texture2D(uThNormal, mat2(0.8, -0.6, 0.6, 0.8) * vThNrmP / 17.0 + 0.37).xy * 2.0 - 1.0;\n' +
          // 第二尺度采样坐标经旋转，切向斜率需用转置矩阵转回世界 XZ；v 行方向与 -Z 对齐
          '  vec2 thSl = thN1 * 0.6 + mat2(0.8, 0.6, -0.6, 0.8) * thN2 * 0.4;\n' +
          '  vec3 thNw = normalize(vThNrmW);\n' +
          '  thNw = normalize(vec3(thNw.x + thSl.x * uThNrmAmt * thNrmK, thNw.y, thNw.z - thSl.y * uThNrmAmt * thNrmK));\n' +
          '  normal = normalize((viewMatrix * vec4(thNw, 0.0)).xyz);\n' +
          '}');
    };
    mat.customProgramCacheKey = () => (baseKey ? baseKey.call(mat) : '') + '|theater-normal-v1';
    mat.userData.theaterNormal = true;
    return true;
  }
  const distanceToSegment = (x, z, a, b) => {
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
  };
  function clear() {
    generation++; previous = null; strikeCd = 0;
    if (!live) return;
    W.scene.remove(live.root);
    // GLB 克隆共享源几何和材质；这里只释放本战区拥有的程序化资源。
    for (const g of live.geometries) g.dispose();
    for (const m of live.materials) m.dispose();
    for (const t of live.textures) t.dispose();
    live = null;
  }
  function apply(d) {
    const key = d ? JSON.stringify(d) : '';
    if (live && live.key === key) return false;
    clear();
    if (!d) return true;
    const spec = profiles[d.profile] || profiles.outpost;
    const root = new THREE.Group(); root.name = '战区-' + d.profile;
    const A = live = { key, d, root, geometries: new Set(), materials: new Set(), textures: new Set(),
      profile: d.profile, landmark: spec[0], visualIdentity: (identities[d.profile] || identities.outpost)[0],
      accent: accents[d.profile] != null ? accents[d.profile] : (identities[d.profile] || identities.outpost)[2], routeMarkers: 0,
      hills: [], roads: 0, water: 0, assets: 0, batches: 0, grid: null, roadSegments: [], waterAreas: [], lodGroups: [] };
    W.scene.add(root);
    const token = generation, rng = mulberry32(d.seed || 1);
    const ox = d.offset.x, oz = d.offset.z;
    const home = d.home || { x: 0, z: 0 }, rally = d.rally || { x: ox, z: oz - 70 };
    const destination = { x: d.center.x, z: d.center.z - 28 };
    // 专用峡谷南侧台地不可铺零高度直路，补给道路绕东缘进入北口。
    const route = d.profile === 'canyon'
      ? [home, rally, { x: ox + 150, z: oz - 150 }, { x: ox + 150, z: oz + 5 }, { x: ox, z: oz + 5 }, destination]
      : [home, rally, { x: ox, z: oz - 80 }, destination];
    const parts = [];
    const color = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
    function part(g, hex, role) { parts.push({ g, c: color(hex), role: materialRoles[role] || materialRoles.structure }); }
    function box(x, y, z, w, h, depth, hex, angle = 0, role = 'structure') {
      const g = new THREE.BoxGeometry(w, h, depth); g.rotateY(angle); g.translate(x, y + h / 2, z); part(g, hex, role);
    }
    function road(a, b, width = 4, hex = 0x756e5c) {
      const len = Math.hypot(b.x - a.x, b.z - a.z); if (len < 0.01) return;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      // 路肩—铺装—车辙三层仍进入同一合批；roadSegments 只记录 gameplay 可读的主路面。
      if (width >= 1) {
        const shoulder = new THREE.Color(spec[4]).lerp(new THREE.Color(hex), 0.24).getHex();
        box(mx, 0.012, mz, width + 1.6, 0.025, len + 0.35, shoulder, yaw);
      }
      box(mx, 0.034, mz, width, 0.030, len, hex, yaw);
      if (width >= 1.2) {
        const rut = new THREE.Color(hex).multiplyScalar(0.68).getHex();
        for (const side of [-1, 1]) {
          const offset = side * width * 0.24;
          box(mx + Math.cos(yaw) * offset, 0.065, mz - Math.sin(yaw) * offset,
            Math.max(0.16, width * 0.095), 0.005, len * 0.96, rut, yaw);
        }
        // 短补片打断长直路的均匀色带，位置由线段参数决定，不消耗地形随机序列。
        const t = 0.31 + (A.roads % 3) * 0.14, patchOffset = (A.roads % 2 ? -1 : 1) * width * 0.08;
        box(a.x + (b.x - a.x) * t + Math.cos(yaw) * patchOffset, 0.065,
          a.z + (b.z - a.z) * t - Math.sin(yaw) * patchOffset, width * 0.42, 0.005,
          Math.min(3.8, len * 0.12), new THREE.Color(hex).multiplyScalar(0.82).getHex(), yaw);
      }
      A.roads++;
      A.roadSegments.push({ a: { ...a }, b: { ...b }, width });
    }
    function segment(points, width, hex) { for (let i = 1; i < points.length; i++) road(points[i - 1], points[i], width, hex); }
    segment(route, 5.5);
    // 与基地既有进场路在南门外衔接，不把宽路直接铺进门禁障碍。
    road(destination, { x: ox, z: oz + 54 }, 2.4);
    if (d.profile === 'urban') {
      // 城镇从基地东侧绕行，北墙与南排楼之间仅留窄巷。
      segment([destination, { x: ox + 40, z: oz + 47 }, { x: ox + 40, z: oz + 91.1 }], 2.4);
      road({ x: ox + 40, z: oz + 91.1 }, { x: ox, z: oz + 91.1 }, 0.7);
    }
    // 目标、救援、友军基地和补给通路严格平坦；侧翼丘陵才进入物理场。
    function protectedAt(x, z) {
      if (Math.hypot(x - home.x, z - home.z) < 25) return true;
      if (Math.abs(x - ox) < 52 && z > oz - 145 && z < oz + 155) return true;
      // 北侧地标拥有自己的平整基础，装饰模型不会被侧翼山坡掩埋。
      if (Math.abs(x - ox) < 205 && z > oz + 133 && z < oz + 255) return true;
      if (['delta', 'river', 'reservoir'].includes(spec[2]) && x < ox - 55 && x > ox - 200 && z > oz - 125 && z < oz + 160) return true;
      for (let i = 1; i < route.length; i++) if (distanceToSegment(x, z, route[i - 1], route[i]) < 11) return true;
      // 专用峡谷由 CanyonRun 接管，这里不制造第二套南部岩壁。
      return d.profile === 'canyon' && z < oz - 8 && Math.abs(x - ox) < 125;
    }
    function hill(x, z, rx, rz, h, shape = 0) { A.hills.push({ x: ox + x, z: oz + z, rx, rz, h, shape }); }
    const shape = spec[1];
    if (shape === 'pass') {
      for (let s of [-1, 1]) for (let i = 0; i < 5; i++) hill(s * (100 + i % 2 * 30), -85 + i * 65, 58, 68, 36 + i * 8, 1);
    } else if (shape === 'terrace') {
      for (let i = 0; i < 5; i++) hill((i % 2 ? -1 : 1) * (105 + i * 8), -60 + i * 48, 56, 55, 12 + i * 4, 2);
    } else if (shape === 'mesa') {
      for (let i = 0; i < 4; i++) hill((i % 2 ? -1 : 1) * (100 + i * 15), -65 + i * 80, 48, 60, 28 + i * 6, 1);
    } else if (shape === 'badlands') {
      for (let i = 0; i < 19; i++) hill((i % 2 ? -1 : 1) * (75 + rng() * 115), -110 + rng() * 350, 14 + rng() * 20, 25 + rng() * 28, 12 + rng() * 23, 1);
    } else if (shape === 'banks') {
      for (let i = 0; i < 7; i++) hill((i % 2 ? -1 : 1) * (145 + rng() * 30), -95 + i * 48, 45, 64, 9 + rng() * 18);
    } else if (shape === 'ridge') {
      for (let i = 0; i < 7; i++) hill((i % 2 ? -1 : 1) * (90 + rng() * 60), -105 + i * 52, 48, 85, 14 + rng() * 22);
    } else if (shape !== 'canyon') {
      for (let i = 0; i < 6; i++) hill((i % 2 ? -1 : 1) * (100 + rng() * 75), -70 + i * 58, 45, 55, shape === 'low' ? 4 + rng() * 7 : 7 + rng() * 11);
    }
    function rawHeight(x, z) {
      if (d.profile === 'canyon') {
        // 延续专用台地边界的岩层高度，在外侧25u缓降至平原。
        const lx = x - ox, lz = z - oz;
        if (lz < -8 && lz > -145 && Math.abs(lx) < 145) {
          const bx = clamp(lx, -120, 120), bz = Math.max(-120, lz);
          const rim = (10 * (1 + 0.05 * Math.sin(bx * 0.19 + 1.1) * Math.sin(bz * 0.23)) + 0.03) * (1 - smoothstep(-16.5, -11, bz));
          if (Math.abs(lx) >= 120 || lz <= -120) return rim * (1 - smoothstep(0, 25, Math.max(Math.abs(lx) - 120, -120 - lz)));
          return 0;
        }
      }
      if (protectedAt(x, z)) return 0;
      let h = 0;
      for (const q of A.hills) {
        const r = Math.hypot((x - q.x) / q.rx, (z - q.z) / q.rz);
        if (r >= 1) continue;
        let k = 1 - smoothstep(q.shape === 1 ? 0.35 : 0, 1, r);
        if (q.shape === 2) k = Math.floor(k * 4) / 4;
        h = Math.max(h, q.h * k);
      }
      // 目标保护区边缘缓坡，防止形成难以预料的垂直台阶。
      const safe = smoothstep(52, 67, Math.abs(x - ox));
      return h * safe;
    }
    const nx = 100, nz = 90, cell = 5, x0 = ox - 250, z0 = oz - 170;
    const heights = new Float32Array((nx + 1) * (nz + 1));
    const geo = new THREE.PlaneGeometry(nx * cell, nz * cell, nx, nz);
    geo.rotateX(-PI / 2); geo.translate(ox, 0, z0 + nz * cell / 2);
    const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), base = color(spec[4]);
    for (let i = 0; i < pos.count; i++) {
      const h = rawHeight(pos.getX(i), pos.getZ(i)); heights[i] = h; pos.setY(i, h + 0.006);
      const k = (0.85 + rng() * 0.14 + Math.min(0.14, h / 220))
        * theaterAlbedoPatch(pos.getX(i), pos.getZ(i), h);
      for (let c = 0; c < 3; c++) cols[i * 3 + c] = base[c] * k;
    }
    // 专用峡谷内挖空通用地面，防止谷底双层地面与北口深度闪烁。
    if (d.profile === 'canyon') {
      const ids = [];
      for (let i = 0; i < geo.index.count; i += 3) {
        const a = geo.index.getX(i), b = geo.index.getX(i + 1), c = geo.index.getX(i + 2);
        const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3 - ox;
        const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3 - oz;
        if (Math.abs(cx) < 120 && cz > -120 && cz < -10) continue;
        ids.push(a, b, c);
      }
      geo.setIndex(ids);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
    const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98 });
    if (W && W.attachGroundEnhancement) W.attachGroundEnhancement(terrainMat, { theater: true });
    attachTerrainDetail(terrainMat);
    attachTerrainNormal(terrainMat);
    const mesh = new THREE.Mesh(geo, terrainMat); mesh.receiveShadow = true; root.add(mesh);
    A.geometries.add(geo); A.materials.add(terrainMat); A.batches++;
    A.grid = { x0, z0, nx, nz, cell, heights }; A.terrainTriangles = geo.index.count / 3;
    // 地表局部水道始终在目标保护带外，不把整个任务切成水面。
    const waterGeos = [];
    function water(x, z, w, depth, angle = 0) {
      const g = new THREE.PlaneGeometry(w, depth); g.rotateX(-PI / 2); g.rotateY(angle); g.translate(ox + x, 0.045, oz + z);
      waterGeos.push(g); A.water++;
      A.waterAreas.push({ x: ox + x, z: oz + z, w, depth, angle });
    }
    const roadKind = spec[2];
    if (['delta', 'river', 'reservoir'].includes(roadKind)) {
      for (let i = 0; i < (roadKind === 'delta' ? 3 : 1); i++) water(roadKind === 'reservoir' ? -145 : -96 - i * 28, 20 + i * 12, roadKind === 'reservoir' ? 75 : 13 + i * 3, roadKind === 'reservoir' ? 150 : 260, roadKind === 'reservoir' ? 0 : (i - 1) * 0.15);
    }
    if (waterGeos.length) {
      const pp = [], nn = [];
      for (const input of waterGeos) {
        const g = input.toNonIndexed(); pp.push(...g.attributes.position.array); nn.push(...g.attributes.normal.array);
        g.dispose(); input.dispose();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
      const m = new THREE.MeshStandardMaterial({ color: 0x386f78, roughness: 0.22, metalness: 0.26 });
      const mesh = new THREE.Mesh(g, m); mesh.name = '战区水系'; root.add(mesh);
      A.geometries.add(g); A.materials.add(m); A.batches++;
    }
    // 支路位于基地南侧接敌平原，避开既有基地建筑和北侧城镇。
    const p = (x, z) => ({ x: ox + x, z: oz - 65 + z * 0.42 });
    if (d.profile === 'canyon') {
      // 谷内道路交给专用路径，外部补给路停在北口。
    } else if (roadKind === 'grid') {
      for (let i = -1; i <= 1; i++) { road(p(-43, 10 + i * 28), p(43, 10 + i * 28), 3.5); road(p(i * 30, -35), p(i * 30, 125), 3.5); }
    } else if (roadKind === 'runway') {
      road(p(-24, -95), p(-24, 135), 13, 0x454b4b); road(p(12, -90), p(12, 130), 4);
      road(p(-24, 0), p(12, 0), 4);
      for (let i = -70; i < 125; i += 18) road(p(-24, i), p(-24, i + 8), 0.5, 0xe1dfc1);
    } else if (roadKind === 'loop' || roadKind === 'switchback') {
      segment([p(0, -75), p(40, -45), p(43, 15), p(30, 65), p(0, 115), p(-35, 65), p(-40, 0), p(0, -75)], 3.5);
      if (roadKind === 'switchback') segment([p(-40, 0), p(-50, 24), p(-26, 48), p(-48, 76), p(-20, 105)], 2.7);
    } else if (roadKind === 'rail') {
      for (let i = -100; i < 140; i += 5) { const q = p(32, i); box(q.x, 0.06, q.z, 5, 0.1, 0.5, 0x51473b); }
      for (let x of [31, 33]) road(p(x, -110), p(x, 150), 0.18, 0x8c9290);
      road(p(0, -35), p(42, -35), 4);
    } else {
      const bend = roadKind === 'bend' ? -34 : 34;
      segment([p(0, -80), p(bend, -35), p(bend, 45), p(0, 100)], 3.2);
      if (roadKind === 'fork' || roadKind === 'delta') segment([p(0, -55), p(-40, 0), p(-40, 95)], 3);
    }
    // 友军后方补给点：实物停机坪、油罐、帐篷与可读标牌。
    box(home.x, 0.025, home.z, 21, 0.04, 21, 0x555f51);
    box(home.x - 6, 0.09, home.z, 1, 0.03, 11, 0xf0e8c2);
    box(home.x + 6, 0.09, home.z, 1, 0.03, 11, 0xf0e8c2);
    box(home.x, 0.09, home.z, 12, 0.03, 1, 0xf0e8c2);
    function sign(x, z, text, tint) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#183b35'; ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = tint; ctx.lineWidth = 7; ctx.strokeRect(5, 5, 502, 118);
      ctx.fillStyle = tint; ctx.font = 'bold 46px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, 256, 82);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      // 正反两面各朝 +Z/-Z 合并进单份 BufferGeometry，保持单 draw call 且正反两面文字都不镜像。
      const front = new THREE.PlaneGeometry(13, 3.25).toNonIndexed();
      const back = new THREE.PlaneGeometry(13, 3.25).rotateY(PI).toNonIndexed();
      const g = new THREE.BufferGeometry();
      const fPos = front.attributes.position.array, bPos = back.attributes.position.array;
      const fUv = front.attributes.uv.array, bUv = back.attributes.uv.array;
      const posArr = new Float32Array(fPos.length + bPos.length);
      posArr.set(fPos, 0); posArr.set(bPos, fPos.length);
      for (let i = 2; i < fPos.length; i += 3) posArr[i] += 0.04;
      for (let i = fPos.length + 2; i < posArr.length; i += 3) posArr[i] -= 0.04;
      const uvArr = new Float32Array(fUv.length + bUv.length);
      uvArr.set(fUv, 0); uvArr.set(bUv, fUv.length);
      g.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      front.dispose(); back.dispose();
      const m = new THREE.MeshBasicMaterial({ map: t, side: THREE.FrontSide });
      const s = new THREE.Mesh(g, m); s.position.set(x, 4, z); root.add(s);
      A.geometries.add(g); A.materials.add(m); A.textures.add(t); A.batches++;
      box(x - 5, 0, z, 0.25, 4, 0.25, 0x607264); box(x + 5, 0, z, 0.25, 4, 0.25, 0x607264);
    }
    sign(home.x, home.z - 14, '友军 FARP · 补给', '#d4f4c7');
    sign(rally.x + 12, rally.z, '前沿集结区', '#f1d887');
    const assetQueue = new Map();
    function asset(key, x, z, length, yaw = 0) {
      let arr = assetQueue.get(key);
      if (!arr) { arr = []; assetQueue.set(key, arr); }
      arr.push({ x, y: groundHeightAt(x, z), z, length, yaw });
    }
    asset('tent', home.x - 17, home.z + 5, 7); asset('fueltank', home.x + 17, home.z + 5, 5);
    // 中景尺度锚点：护栏、油桶和碎石使用既有正式 GLB，沿用实例化/LOD，不进入目标或碰撞集合。
    for (const side of [-1, 1]) {
      asset('barrier', rally.x + side * 10, rally.z - 4, 2.8, PI / 2);
      asset('barrier', rally.x + side * 10, rally.z + 1, 2.8, PI / 2);
      asset('rubble', destination.x + side * 24, destination.z + 12 + side * 5, 3.2, side * 0.4);
    }
    asset('drums', home.x + 13, home.z - 9, 1.4); asset('drums', home.x + 15, home.z - 7.8, 1.2);
    const lx = ox + 72, lz = oz + 145;
    const kind = spec[3];
    if (kind === 'crane') {
      box(lx, 0, lz, 3, 26, 3, 0xaa843a); box(lx, 23, lz, 34, 2, 2, 0xb39146);
      for (let i = 0; i < 7; i++) box(lx - 15 + i * 5, 0, lz + 15, 4, 2 + i % 3 * 2, 7, 0x76695a);
      asset('container', lx - 22, lz - 13, 10);
    } else if (kind === 'dock' || kind === 'bridge' || kind === 'dam') {
      const bx = roadKind === 'reservoir' ? ox - 145 : roadKind === 'delta' ? ox - 118 : ox - 100, bz = oz + (roadKind === 'reservoir' ? 95 : 140);
      box(bx, 0, bz, kind === 'dam' || roadKind === 'delta' ? 110 : 80, kind === 'dam' ? 7 : 1.2, kind === 'dock' ? 12 : 7, 0x8a8979);
      for (let i = -3; i <= 3; i++) box(bx + i * 10, 0, bz, 1.8, 2.5, 8, 0x777766);
      asset('warehouse', ox - 65, oz + 165, 14);
    } else if (kind === 'hangar' || kind === 'depot' || kind === 'headquarters' || kind === 'village') {
      const n = kind === 'village' ? 8 : 4;
      for (let i = 0; i < n; i++) asset(kind === 'village' ? 'house2f' : 'warehouse', ox + (i % 2 ? -1 : 1) * (65 + (i >> 1) * 20), oz + 150 + i % 3 * 20, kind === 'village' ? 9 : 16, PI / 2);
      asset('commtower', lx, lz, 8);
    } else if (kind === 'camp') {
      for (let i = 0; i < 6; i++) asset('tent', lx + i % 3 * 12, lz + (i >> 1) * 12, 8);
    } else if (kind === 'tower') {
      // 边境哨站/孤峰台地专属观测塔：三段收分塔身 + 顶部瞭望台 + 四周斜撑，
      // 与旧"单一塔柱+帽顶"通用剪影区分，进场即认得出战区。
      const td = 0x5b6650, tt = 0x8f9779;
      box(lx, 0, lz, 6.5, 1.2, 6.5, td); box(lx, 1.2, lz, 5, 9, 5, td); box(lx, 10.2, lz, 4, 8, 4, td); box(lx, 18.2, lz, 3, 6, 3, td);
      box(lx, 24.2, lz, 7.5, 0.6, 7.5, tt); box(lx, 24.8, lz, 5.5, 2.6, 5.5, tt); box(lx, 27.4, lz, 6.4, 0.5, 6.4, tt);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(lx + sx * 5.2, 0, lz + sz * 5.2, 0.9, 10.5, 0.9, td);
      asset('bunker', lx + 15, lz + 8, 8);
    } else if (kind === 'mast') {
      // 盐湖平原/侵蚀荒原专属信号桅杆：细高三段单柱 + 三层信号横担 +
      // 顶部灯台与拉线锚块，与观测塔的厚重剪影区分。
      const md = 0x6e7a72, mt = 0xa9b3a4;
      box(lx, 0, lz, 3, 1, 3, md); box(lx, 1, lz, 1.8, 10, 1.8, md); box(lx, 11, lz, 1.4, 10, 1.4, md); box(lx, 21, lz, 1, 9, 1, md);
      box(lx, 8.5, lz, 9, 0.5, 0.8, mt); box(lx, 16.5, lz, 7, 0.5, 0.7, mt); box(lx, 23.5, lz, 5, 0.5, 0.6, mt);
      box(lx, 30, lz, 2.2, 1.8, 2.2, mt);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(lx + sx * 7, 0, lz + sz * 7, 1.4, 1, 1.4, md);
      asset('bunker', lx + 15, lz + 8, 8);
    } else {
      box(lx, 0, lz, 5, 20, 5, 0x636e5c); box(lx, 18, lz, 11, 3, 9, 0x827b60);
      if (kind === 'gate') { box(lx - 22, 0, lz, 4, 11, 6, 0x76796c); box(lx - 11, 10, lz, 26, 2, 5, 0x90917e); }
      asset('bunker', lx + 15, lz + 8, 8);
    }
    for (const [key, entries] of assetQueue) {
      _loadPropModels()[key].then(src => {
        if (!src || live !== A || generation !== token) return;
        const proto = src.clone(true);
        const pb = new THREE.Box3().setFromObject(proto, true);
        const ps = pb.getSize(new THREE.Vector3()), pc = pb.getCenter(new THREE.Vector3());
        if (entries.length >= 2) {
          const refLen = entries[0].length;
          const k0 = refLen / Math.max(ps.x, ps.z, 0.001);
          proto.scale.multiplyScalar(k0);
          proto.position.set(-pc.x * k0, -pb.min.y * k0, -pc.z * k0);
          const wrap = new THREE.Group(); wrap.add(proto); wrap.updateMatrixWorld(true);
          const instGroup = new THREE.Group(); instGroup.name = 'theater-inst-' + key;
          const parts = [];
          wrap.traverse(o => { if (o.isMesh && o.geometry) parts.push({ geo: o.geometry, mat: o.material, localM: o.matrixWorld.clone() }); });
          const wm = new THREE.Matrix4(), imM = new THREE.Matrix4(), rm = new THREE.Matrix4();
          let cx = 0, cz = 0;
          for (const e of entries) { cx += e.x; cz += e.z; }
          cx /= entries.length; cz /= entries.length;
          for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, entries.length);
            im.castShadow = false; im.receiveShadow = true; im.frustumCulled = true;
            for (let i = 0; i < entries.length; i++) {
              const e = entries[i];
              rm.makeRotationY(e.yaw);
              const sRatio = e.length / Math.max(refLen, 0.001);
              wm.copy(rm).scale(new THREE.Vector3(sRatio, sRatio, sRatio)).setPosition(e.x, e.y, e.z);
              imM.multiplyMatrices(wm, part.localM);
              im.setMatrixAt(i, imM);
            }
            im.instanceMatrix.needsUpdate = true;
            if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
            instGroup.add(im);
          }
          // 远距 LOD2 剪影简模（每件一个合批盒子，切换时仅 1 次 draw call）
          const proxyGeo = new THREE.BoxGeometry(Math.max(1.2, ps.x * k0), Math.max(1.2, ps.y * k0), Math.max(1.2, ps.z * k0));
          // D2：远景 proxy 不再与地面同色——向 0xe2dccb 亮色 lerp 35%，保留轮廓对比
          const proxyMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(spec[4]).lerp(new THREE.Color(0xe2dccb), 0.35) });
          const proxyIm = new THREE.InstancedMesh(proxyGeo, proxyMat, entries.length);
          proxyIm.castShadow = false; proxyIm.receiveShadow = false; proxyIm.visible = false;
          const pyHalf = Math.max(1.2, ps.y * k0) * 0.5;
          for (let i = 0; i < entries.length; i++) {
            const e = entries[i], sRatio = e.length / Math.max(refLen, 0.001);
            rm.makeRotationY(e.yaw).scale(new THREE.Vector3(sRatio, sRatio, sRatio)).setPosition(e.x, e.y + pyHalf * sRatio, e.z);
            proxyIm.setMatrixAt(i, rm);
          }
          proxyIm.instanceMatrix.needsUpdate = true;
          A.geometries.add(proxyGeo); A.materials.add(proxyMat);
          // 为重复战区地标建筑群补挂 1 次 Draw Call 底部接触 AO，消除浮空感
          if (typeof document !== 'undefined') {
            const aoCv = document.createElement('canvas'); aoCv.width = aoCv.height = 64;
            const ax = aoCv.getContext('2d');
            if (ax) {
              const ag = ax.createRadialGradient(32, 32, 8, 32, 32, 31);
              ag.addColorStop(0, 'rgba(12,10,8,0.48)'); ag.addColorStop(0.7, 'rgba(16,14,12,0.28)'); ag.addColorStop(1, 'rgba(16,14,12,0)');
              ax.fillStyle = ag; ax.fillRect(0, 0, 64, 64);
            }
            const aoTex = new THREE.CanvasTexture(aoCv);
            const aoGeo = new THREE.PlaneGeometry(Math.max(1.4, ps.x * k0 * 1.15), Math.max(1.4, ps.z * k0 * 1.15));
            const aoMat = new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
            const aoIm = new THREE.InstancedMesh(aoGeo, aoMat, entries.length);
            aoIm.renderOrder = 1;
            const aq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -PI / 2), yq = new THREE.Quaternion(), ya = new THREE.Vector3(0, 1, 0);
            const ap = new THREE.Vector3(), asc = new THREE.Vector3();
            for (let i = 0; i < entries.length; i++) {
              const e = entries[i], sRatio = e.length / Math.max(refLen, 0.001);
              yq.setFromAxisAngle(ya, e.yaw).multiply(aq);
              ap.set(e.x, e.y + 0.03, e.z);
              asc.set(sRatio, sRatio, 1);
              rm.compose(ap, yq, asc);
              aoIm.setMatrixAt(i, rm);
            }
            aoIm.instanceMatrix.needsUpdate = true;
            A.geometries.add(aoGeo); A.materials.add(aoMat); A.textures.add(aoTex);
            instGroup.add(aoIm);
          }
          root.add(instGroup); root.add(proxyIm);
          A.lodGroups.push({ hi: instGroup, lo: proxyIm, cx, cz, lod: 0 });
          A.assets += entries.length;
        } else {
          for (const e of entries) {
            const inst = src.clone(true);
            const k = e.length / Math.max(ps.x, ps.z, 0.001);
            inst.scale.multiplyScalar(k); inst.position.set(-pc.x * k, -pb.min.y * k, -pc.z * k);
            const g = new THREE.Group(); g.add(inst); g.position.set(e.x, e.y, e.z); g.rotation.y = e.yaw;
            inst.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
            root.add(g);
            if (HOST.mergeStatics) { g.updateMatrixWorld(true); HOST.mergeStatics({ group: g }); }
            A.lodGroups.push({ hi: g, lo: null, cx: e.x, cz: e.z, lod: 0 });
            A.assets++;
          }
        }
      });
    }
    // 路线标记只进 parts，不登记道路、水系或物理网格；每条路线最多十二对。
    // 分段弧长采样不消耗地形随机序列，相同部署重建时顶点和数量完全一致。
    const identity = identities[d.profile] || identities.outpost, pattern = identity[1];
    // D1：trim 默认沿用身份表第二色，有专属 accent 时优先用 accent（保持明度相近）。
    const trim = accents[d.profile] != null ? accents[d.profile] : identity[2];
    const markerBox = (x, y, z, w, h, depth, hex, angle = 0) => {
      const paint = hex === trim ? new THREE.Color(hex).multiplyScalar(0.72).getHex() : hex;
      box(x, y, z, w, h, depth, paint, angle, hex === trim ? 'routeTrim' : 'routeBase');
    };
    const routeLengths = route.slice(1).map((b, i) => Math.hypot(b.x - route[i].x, b.z - route[i].z));
    const routeLength = routeLengths.reduce((sum, len) => sum + len, 0);
    const stations = Math.min(12, Math.floor(Math.max(0, routeLength - 28) / 30));
    for (let i = 0; i < stations; i++) {
      let along = 14 + (routeLength - 28) * (i + 0.5) / stations, leg = 0;
      while (leg < routeLengths.length - 1 && along > routeLengths[leg]) along -= routeLengths[leg++];
      const a = route[leg], b = route[leg + 1], len = routeLengths[leg];
      if (len < 0.01) continue;
      const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, yaw = Math.atan2(dx, dz);
      for (const side of [-1, 1]) {
        const x = a.x + dx * along + dz * side * 7.2, z = a.z + dz * along - dx * side * 7.2;
        const y = rawHeight(x, z) + 0.06, dark = 0x39473f;
        // 深色基座与浅色帽沿共用既有哑光材质；形状在夜间也不只依赖颜色。
        markerBox(x, y, z, 1.5, 0.35, 1.5, dark, yaw);
        if (pattern === 'gate') {
          for (const edge of [-1, 1]) markerBox(x + dz * edge * 0.7, y + 0.35, z - dx * edge * 0.7, 0.28, 3.4, 0.4, trim, yaw);
          markerBox(x, y + 3.5, z, 1.9, 0.28, 0.5, trim, yaw);
        } else if (pattern === 'fin') {
          markerBox(x, y + 0.35, z, 0.45, 4.2, 1.4, dark, yaw);
          markerBox(x, y + 3.2, z, 0.6, 0.65, 1.65, trim, yaw);
        } else if (pattern === 'step') {
          for (let tier = 0; tier < 3; tier++) markerBox(x, y + 0.35 + tier * 0.8, z, 2.1 - tier * 0.5, 0.8, 1.2, tier === 1 ? dark : trim, yaw);
        } else if (pattern === 'dam') {
          // 水库独立闸墩轮廓（基座 + 非对称双塔 + 闸梁 = 4 box / 48 三角形）：与三角洲门框造型区分。
          markerBox(x - dz * 0.55, y + 0.35, z + dx * 0.55, 0.5, 2.2, 0.9, trim, yaw);
          markerBox(x + dz * 0.55, y + 0.35, z - dx * 0.55, 0.55, 3.8, 0.9, trim, yaw);
          markerBox(x, y + 2.55, z, 1.85, 0.36, 0.55, trim, yaw);
        } else {
          markerBox(x, y + 0.35, z, 0.4, 2.7, 0.4, dark, yaw);
          markerBox(x, y + 2.5, z, pattern === 'bar' ? 2.3 : 0.9, 0.45, pattern === 'bar' ? 0.4 : 0.9, trim, yaw);
          if (pattern === 'bar') markerBox(x, y + 1.6, z, 1.65, 0.32, 0.4, trim, yaw);
        }
        A.routeMarkers++;
      }
    }
    // 一个顶点色批次承载静态道路、既有地标和路线标记；合并后统一登记 live 并释放输入。
    if (parts.length) {
      const positions = [], normals = [], colors = [], roles = [];
      for (const q of parts) {
        const g = q.g.index ? q.g.toNonIndexed() : q.g;
        const pa = g.attributes.position, na = g.attributes.normal;
        for (let i = 0; i < pa.count; i++) { positions.push(pa.getX(i), pa.getY(i), pa.getZ(i)); normals.push(na.getX(i), na.getY(i), na.getZ(i)); colors.push(...q.c); roles.push(...q.role); }
        if (g !== q.g) g.dispose(); q.g.dispose();
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.setAttribute('materialRole', new THREE.Float32BufferAttribute(roles, 2));
      // 同一个标准材质按顶点读取粗糙度/金属度，并注入世界空间骨料颗粒纹理 + 底部 1.2u 地面接触 AO（零新增 Draw Call）。
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
      m.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 materialRole; varying vec2 vMaterialRole; varying vec3 vThWorld; varying vec3 vThNormal;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMaterialRole = materialRole; vThWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vThNormal = normalize(mat3(modelMatrix) * objectNormal);');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vMaterialRole; varying vec3 vThWorld; varying vec3 vThNormal;')
          .replace('#include <color_fragment>', '#include <color_fragment>\nfloat thGrain = sin(vThWorld.x * 3.7 + sin(vThWorld.z * 2.9)) * cos(vThWorld.z * 4.1 - vThWorld.x * 1.7);\ndiffuseColor.rgb *= 1.0 + thGrain * 0.055;\nif (vThNormal.y > 0.85) {\n  float thWear = sin(vThWorld.x * 0.85 + vThWorld.z * 0.85) * 0.035;\n  diffuseColor.rgb *= 1.0 + thWear;\n  if (vMaterialRole.x > 0.95) {\n    float thCrack = smoothstep(0.965, 0.995, abs(sin(vThWorld.x * 0.53 + vThWorld.z * 0.17) * cos(vThWorld.z * 0.71 - vThWorld.x * 0.09)));\n    diffuseColor.rgb *= 1.0 - thCrack * 0.09;\n  }\n} else if (abs(vThNormal.y) < 0.6) {\n  diffuseColor.rgb *= mix(0.68, 1.0, smoothstep(0.0, 1.2, max(vThWorld.y, 0.0)));\n}')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * vMaterialRole.x + thGrain * 0.08, 0.05, 1.0);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vMaterialRole.y;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vMaterialRole.y > 0.2) totalEmissiveRadiance += diffuseColor.rgb * 0.10;');
      };
      m.customProgramCacheKey = () => 'theater-material-roles-v2';
      const mm = new THREE.Mesh(g, m); mm.receiveShadow = true; root.add(mm); A.geometries.add(g); A.materials.add(m); A.batches++;
    }
    return true;
  }
  function groundHeightAt(x, z) {
    if (!live || !live.grid) return 0;
    if (live.profile === 'canyon' && Math.abs(x - live.d.offset.x) < 120 && z > live.d.offset.z - 120 && z < live.d.offset.z - 10) return 0;
    const g = live.grid, fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    if (ix < 0 || iz < 0 || ix >= g.nx || iz >= g.nz) return 0;
    const u = fx - ix, w = fz - iz, i = iz * (g.nx + 1) + ix;
    const a = g.heights[i], b = g.heights[i + 1], c = g.heights[i + g.nx + 1], d = g.heights[i + g.nx + 2];
    // PlaneGeometry 每格沿右上至左下的对角线分成两个三角形。
    return u + w <= 1 ? a + (b - a) * u + (c - a) * w : d + (c - d) * (1 - u) + (b - d) * (1 - w);
  }
  function occluded(ax, ay, az, bx, by, bz) {
    if (!live) return false;
    const len = Math.hypot(bx - ax, by - ay, bz - az), n = Math.ceil(len / 2);
    for (let i = 1; i < n; i++) { const t = i / n; if (groundHeightAt(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t + 0.1) return true; }
    return false;
  }
  // v6-g1：旋翼圈 8 点采样提到闭包外（原 collide 每帧新建），当前位置结果复用一次
  function ring(x, z) { let h = 0; for (let i = 0; i < 8; i++) h = Math.max(h, groundHeightAt(x + Math.cos(i * PI / 4) * 3, z + Math.sin(i * PI / 4) * 3)); return h; }
  function collide(F, dt) {
    if (!live) return null;
    strikeCd = Math.max(0, strikeCd - dt);
    let ev = null;
    const here = F.state !== 'ground' ? ring(F.x, F.z) : 0;
    if (F.state !== 'ground' && here > F.alt + 1.7) {
      if (previous && ring(previous.x, previous.z) <= F.alt + 1.7) { F.x = previous.x; F.z = previous.z; }
      else F.alt = Math.max(F.alt, here - 1.68);
      ev = strikeCd ? 'scrape' : 'strike'; if (!strikeCd) strikeCd = 1;
    }
    F.alt = Math.max(F.alt, groundHeightAt(F.x, F.z));
    if (!previous) previous = { x: F.x, z: F.z }; else { previous.x = F.x; previous.z = F.z; }
    return ev;
  }
  function updateLOD(camPos) {
    if (!live || !camPos || !live.lodGroups) return;
    for (const item of live.lodGroups) {
      const d = Math.hypot(camPos.x - item.cx, camPos.z - item.cz);
      const next = item.lod === 0 ? (d > 145 ? 1 : 0) : (d < 135 ? 0 : 1);
      if (next === item.lod) continue;
      item.lod = next;
      if (item.lo) {
        item.hi.visible = next === 0;
        item.lo.visible = next === 1;
      } else {
        item.hi.visible = next === 0;
      }
    }
  }
  return { apply, groundHeightAt, occluded, collide, updateLOD,
    landmark: () => live ? live.landmark : '',
    dispose: clear,
    state: () => live ? { profile: live.profile, landmark: live.landmark, visualIdentity: live.visualIdentity, accent: live.accent, routeMarkers: live.routeMarkers, hills: live.hills.length, roads: live.roads, water: live.water, assets: live.assets, batches: live.batches, terrainTriangles: live.terrainTriangles, roadSegments: live.roadSegments.map(r => ({ ...r, a: { ...r.a }, b: { ...r.b } })), waterAreas: live.waterAreas.map(w => ({ ...w })), cacheEntries: 1 } : { profile: null, landmark: null, visualIdentity: null, accent: null, routeMarkers: 0, hills: 0, roads: 0, water: 0, assets: 0, batches: 0, cacheEntries: 0 } };
};
