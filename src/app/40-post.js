// ============================================================
// 40-post.js — 后处理：亮部提取 -> 高斯 mip 链 -> 叠加 -> ACES + 色散 + 暗角 + 颗粒
// ============================================================

// 5-tap 可分离模糊核（核形/采样偏移 ±1、±2 texel 保持不变）。
// v7-fix：原始权重 [±1, 中心, ±2] = [0.227027, 0.316216, 0.070270] 的总和只有 0.910810，
// 每趟（横或纵）损失约 8.9%，每级（横+纵）只剩 0.8296，级联到第 4 级只剩约 47%。
// 现按总和归一（总能量 = 1，核形不变 → 辉光半径不变），并由 bloomGainComp 对每个
// 画质档的辉光总量做补偿：补偿后各档“全屏均匀亮部”的辉光总量与旧实现完全相等，
// 变化只在于各级之间的占比（宽级不再被逐级衰减）。
const BLUR_W_RAW = [0.227027, 0.316216, 0.070270];
const BLUR_W_SUM = BLUR_W_RAW[1] + 2 * BLUR_W_RAW[0] + 2 * BLUR_W_RAW[2];
const BLUR_W = BLUR_W_RAW.map(w => w / BLUR_W_SUM);
// top = 参与叠加的级数：旧实现第 i 级（0 起）能量 = (BLUR_W_SUM²)^(i+1)，叠加系数 1/(i+1)；
// 归一后每级能量 = 1。补偿系数 = 旧总量 / 新总量。
function bloomGainComp(top) {
  const g = BLUR_W_SUM * BLUR_W_SUM;
  let oldE = 0, newE = 0;
  for (let i = 0; i < top; i++) { oldE += Math.pow(g, i + 1) / (i + 1); newE += 1 / (i + 1); }
  return newE > 0 ? oldE / newE : 1;
}

class Composer {
  constructor(renderer, W) {
    this.renderer = renderer;
    this.W = W;
    this.levels = 4;
    this.activeLevels = 4;
    this.enabled = true;
    this.uThresh = 1.08;
    this.uKnee = 0.65;
    this.strength = 0.62;
    this.exposure = 1.0;
    this.chroma = 1.0;
    this.grain = 1.0;
    this.vignette = 1.0;
    // 电影镜头包 S2/S3 状态（70-app 每帧驱动）
    this.sunPos = new THREE.Vector2(-2, -2);   // 太阳屏幕坐标（<-1 = 屏外）
    this.flare = 0.0;                          // 光晕强度
    this.flash = 0.0;                          // 击毁白闪
    this.thermal = 0;                          // P5-G3 热成像（70-nightops 开关）
    this.thermalPolarity = 0;                  // 0=白热 1=黑热
    this.thermalMode = 0;                      // 0=白热 1=黑热 2=FLIR 绿磷夜视
    this.shake = 0.0;                          // 震屏幅度
    // 电影镜头包第 2 阶段 M3：体积光 God Rays（70-app 每帧驱动）
    this.god = 0.0;                            // 体积光强度（沙暴加成由 70-app 算好传入）
    this.godOn = true;                         // 0.75 画质档关闭（setQuality 门控）
    this.ditherOn = true;                      // v7-fix：最终输出有序抖动（setQuality 门控，0.75 档关）
    this.godCol = new THREE.Vector3(1.0, 0.85, 0.6);  // 太阳光色（god 光柱着色）
    // 电影镜头包第 3 阶段 M2：景深 DOF（70-app 每帧驱动）
    this.dof = 0.0;                            // 景深强度 0..1（FPV/锁定目标启用）
    this.dofOn = true;                         // 0.75 画质档关闭（setQuality 门控）
    this.focus = 15;                           // 聚焦距离（相机空间，u）
    // V3 屏幕空间 AO（只最高档 preset.ssao 开启）
    this.aoOn = false;
    this.aoRadius = 0.9;
    this.aoFar = 60;
    this.aoStrength = 0.8;
    this.aoRT = null;
    this.aoRT2 = null;

    const opts = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      colorSpace: THREE.LinearSRGBColorSpace,
      depthBuffer: true,
      stencilBuffer: false,
    };
    this.sceneRT = new THREE.WebGLRenderTarget(2, 2, { ...opts, samples: 4 });
    // M2 景深：可采样深度纹理（渲染场景时 renderer 自动写入，供 DOF pass 读取）
    this.sceneRT.depthTexture = new THREE.DepthTexture(2, 2);
    // 保存 RT 选项供低档释放后的惰性重建（修复七：原子重建/代 identity）
    this._rtOpts = opts;
    // 本地优化 2026-10-30：pass 输出 RT（模糊链 mips a/b、godRT、dofRT）只承接
    // 全屏四边形色彩 pass，不做深度测试/写入——省掉深度附件（约 10 张 RT 的深度
    // 显存与每帧 clear 带宽）。sceneRT 是场景渲染目标，深度附件保留不动。
    const passOpts = { ...opts, depthBuffer: false };
    this._passOpts = passOpts;
    this._rtGen = 0;
    this.sceneRT.userData = { gen: 0 };
    this.sceneRT.depthTexture.userData = { gen: 0 };

    // 每级两张：A 存横向模糊结果，B 存纵向
    this.mips = [];
    for (let i = 0; i < this.levels; i++) {
      this.mips.push({
        a: new THREE.WebGLRenderTarget(2, 2, passOpts),
        b: new THREE.WebGLRenderTarget(2, 2, passOpts),
      });
    }

    // M3 体积光：低分辨率（1/4）径向光柱 RT
    this.godRT = new THREE.WebGLRenderTarget(2, 2, { ...passOpts, samples: 0 });

    // M2 景深：半分辨率散焦 RT + pass（读 scene 彩色 + depth 深度，按
    // |focus-depth| 环形采样——光斑近似；仅 FPV/锁定目标启用，0.75 档关闭）
    this.dofRT = new THREE.WebGLRenderTarget(2, 2, { ...passOpts, samples: 0 });
    // V3 屏幕空间 AO（接触阴影，只最高档开启）：半分辨率 + 双边模糊
    this.aoPass = new FSQuad(new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: null },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uProj: { value: new THREE.Vector2(1, 1) },
        uNear: { value: 0.05 },
        uFar: { value: 2000 },
        uRadius: { value: 0.9 },
        uAoFar: { value: 60 },
        uIntensity: { value: 0.8 },
      },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDepth;
        uniform vec2 uTexel, uProj;
        uniform float uNear, uFar, uRadius, uAoFar, uIntensity;
        float linZ(float ndc) { return uNear * uFar / (uFar - ndc * (uFar - uNear)); }
        vec3 viewPos(vec2 uv) {
          float z = linZ(clamp(texture2D(tDepth, uv).x, 0.0, 1.0));
          return vec3((uv * 2.0 - 1.0) / uProj * z, -z);
        }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 p = viewPos(vUv);
          float z = -p.z;
          if (z > uAoFar) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
          vec3 pr = viewPos(vUv + vec2(uTexel.x, 0.0)), pl = viewPos(vUv - vec2(uTexel.x, 0.0));
          vec3 pu = viewPos(vUv + vec2(0.0, uTexel.y)), pd = viewPos(vUv - vec2(0.0, uTexel.y));
          vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? pr - p : p - pl;
          vec3 dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? pu - p : p - pd;
          vec3 n = normalize(cross(dx, dy));
          float rs = min(uRadius * uProj.y * 0.5 / z, 0.10);
          float asp = uProj.y / uProj.x;
          float a0 = hash(gl_FragCoord.xy) * 6.2831853;
          float occ = 0.0;
          float r2 = uRadius * uRadius;
          for (int i = 0; i < 12; i++) {
            float t = (float(i) + 0.5) / 12.0;
            float a = a0 + t * 6.2831853 * 2.6;
            vec2 o = vec2(cos(a) / asp, sin(a)) * (t * rs);
            vec3 v = viewPos(vUv + o) - p;
            float vv = dot(v, v);
            float fall = max(0.0, 1.0 - vv / r2);
            occ += fall * max(0.0, dot(v, n) * inversesqrt(vv + 1e-6) - 0.18);
          }
          float ao = clamp(1.0 - uIntensity * occ / 12.0 * 1.6, 0.0, 1.0);
          ao = mix(ao, 1.0, smoothstep(uAoFar * 0.6, uAoFar, z));
          gl_FragColor = vec4(ao, z, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.aoBlur = new FSQuad(new THREE.ShaderMaterial({
      uniforms: {
        tAo: { value: null },
        uDir: { value: new THREE.Vector2(1, 0) },
        uTexel: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tAo;
        uniform vec2 uDir, uTexel;
        void main(){
          vec4 c = texture2D(tAo, vUv);
          float z0 = c.g;
          float s = c.r, w = 1.0;
          for (int i = -4; i <= 4; i++) {
            if (i == 0) continue;
            vec4 t = texture2D(tAo, vUv + uDir * uTexel * float(i));
            float wz = max(0.0, 1.0 - abs(t.g - z0) / (0.04 * z0 + 0.05));
            float wg = exp(-float(i * i) / 8.0);
            s += t.r * wg * wz; w += wg * wz;
          }
          gl_FragColor = vec4(s / w, z0, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));
    const SAFE_HDR_GLSL = /* glsl */`
      float safeUnit(float x){
        return x >= 0.0 && x < 1.0 ? x : (x >= 1.0 ? 1.0 : 0.0);
      }
      vec3 safeHdr(vec3 x){
        return vec3(
          x.r >= 0.0 && x.r < 64.0 ? x.r : (x.r >= 64.0 ? 64.0 : 0.0),
          x.g >= 0.0 && x.g < 64.0 ? x.g : (x.g >= 64.0 ? 64.0 : 0.0),
          x.b >= 0.0 && x.b < 64.0 ? x.b : (x.b >= 64.0 ? 64.0 : 0.0)
        );
      }`;

    this.dofPass = new FSQuad(new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        uFocus: { value: 45 },
        // 【2026-09-15 修正：原为 uDoF=2.0 的"硬半宽"——coc=(uFocus-vz)/2 在
        //  |Δ|≥2u 立刻饱和到 1，blurPx 打到 12（半分辨率像素）= 全分辨率 24px。
        //  后果：只要焦点与目标距离差 2u 以上，目标就糊成一团黑斑（用户实测
        //  "FPV 攻击目标全模糊、只能盲狙"）。改为【相对失焦】模型：
        //    rel = |vz-uFocus| / max(uFocus,1)
        //    k   = clamp((rel-uClear)/uFade, 0, 1);  blurPx = k*k*uMaxBlur
        //  uClear=0.30 ⇒ 焦点距离 ±30% 内基本清晰（45u 焦点 ⇒ 31.5~58.5u 全锐），
        //  uFade=0.60 过渡带，uMaxBlur=3.5（半分辨率像素 ≈ 全分辨率 7px）封顶。
        //  交战距离（35~48u 靶环）因此始终锐利，只有近景与远景才散焦。】
        uClear: { value: 0.30 },
        uFade: { value: 0.60 },
        uMaxBlur: { value: 3.5 },
        uNear: { value: 0.05 },
        uFar: { value: 2000 },
        uTexel: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tScene, tDepth;
        uniform float uFocus, uClear, uFade, uMaxBlur, uNear, uFar;
        uniform vec2 uTexel;
        ${SAFE_HDR_GLSL}
        // 非线性 NDC 深度 -> 相机空间距离（相机到被摄物）
        float linZ(float ndc) { return uNear * uFar / (uFar - ndc * (uFar - uNear)); }
        void main(){
          float d = clamp(texture2D(tDepth, vUv).x, 0.0, 1.0);
          float vz = linZ(d);
          // 弥散圆 CoC（2026-09-15 重做，见 uniforms 注释）：相对失焦量按焦点
          // 距离归一——远景 20u 与近景 20u 的观感差本就不同；再经 uClear 清晰区
          // 与平方软启动，使"焦点附近一大段"保持锐利，只会把明显的前后景散焦。
          float rel = abs(vz - uFocus) / max(uFocus, 1.0);
          float k = clamp((rel - uClear) / max(uFade, 1e-3), 0.0, 1.0);
          float blurPx = k * k * uMaxBlur;
          vec3 col = safeHdr(texture2D(tScene, vUv).rgb);
          if (blurPx > 0.5) {
            // 8 方向 × 3 环同心采样，权重随环衰减（轻量 bokeh 近似，
            // 半分辨率下 24 采样/像素成本可控）
            vec3 acc = vec3(0.0);
            float wsum = 0.0;
            for (int i = 0; i < 8; i++) {
              float a = float(i) / 8.0 * 6.2831853;
              vec2 dir = vec2(cos(a), sin(a));
              for (int r = 1; r <= 3; r++) {
                vec2 off = dir * (blurPx * float(r) / 3.0) * uTexel;
                float w = 1.0 / float(r);
                acc += safeHdr(texture2D(tScene, vUv + off).rgb) * w;
                wsum += w;
              }
            }
            col = (col * 0.45 + acc) / (0.45 + wsum);
          }
          gl_FragColor = vec4(safeHdr(col), k);
        }`,
      depthTest: false, depthWrite: false,
    }));

    this.bright = new FSQuad(new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uThresh: { value: this.uThresh },
        uKnee: { value: this.uKnee },
      },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform float uThresh, uKnee;
        ${SAFE_HDR_GLSL}
        void main(){
          vec3 c = safeHdr(texture2D(tDiffuse, vUv).rgb);
          float l = max(c.r, max(c.g, c.b));
          // 软门限：knee 区间内平滑过渡，避免硬边
          float k = uKnee * uThresh + 1e-5;
          float soft = clamp(l - uThresh + k, 0.0, 2.0 * k);
          soft = soft * soft / (4.0 * k + 1e-5);
          float w = max(soft, l - uThresh) / max(l, 1e-5);
          gl_FragColor = vec4(c * w, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));

    this.blur = new FSQuad(new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uDir: { value: new THREE.Vector2(1, 0) },
        uTexel: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform vec2 uDir, uTexel;
        void main(){
          vec2 o = uDir * uTexel;
          vec3 s = texture2D(tDiffuse, vUv).rgb * ${BLUR_W[1].toFixed(6)};
          s += texture2D(tDiffuse, vUv + o).rgb * ${BLUR_W[0].toFixed(6)};
          s += texture2D(tDiffuse, vUv - o).rgb * ${BLUR_W[0].toFixed(6)};
          s += texture2D(tDiffuse, vUv + o * 2.0).rgb * ${BLUR_W[2].toFixed(6)};
          s += texture2D(tDiffuse, vUv - o * 2.0).rgb * ${BLUR_W[2].toFixed(6)};
          gl_FragColor = vec4(s, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));

    this.copy = new FSQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uAmp: { value: 1.0 } },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform float uAmp;
        void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb * uAmp, 1.0); }`,
      blending: THREE.AdditiveBlending,
      depthTest: false, depthWrite: false, transparent: true,
    }));

    // M3 体积光：沿"像素→太阳"方向径向累积亮部亮度——太阳光被遮挡体
    //（机身/沙尘/云隙）切割，从太阳辐射出可见光柱。quarter 分辨率 + 20
    // 次采样控制成本；final pass 以太阳光色叠加（ACES 前，线性域）。
    this.godRays = new FSQuad(new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        uSunPos: { value: new THREE.Vector2(-2, -2) },
      },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tScene;
        uniform vec2 uSunPos;
        ${SAFE_HDR_GLSL}
        void main(){
          vec2 d = vUv - uSunPos;
          float dist = clamp(length(d), 0.0, 0.95);
          vec2 dir = d / max(dist, 1e-5);
          float acc = 0.0;
          for (int i = 0; i < 20; i++) {
            float t = (float(i) + 0.5) / 20.0;
            vec3 c = safeHdr(texture2D(tScene, uSunPos + dir * t * dist).rgb);
            acc += dot(c, vec3(0.299, 0.587, 0.114));
          }
          acc /= 20.0;
          gl_FragColor = vec4(vec3(acc), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));

    this.final = new FSQuad(new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        uExposure: { value: 1.0 },
        uBloom: { value: 0.55 },
        uChroma: { value: 1.0 },
        uGrain: { value: 1.0 },
        uVign: { value: 1.0 },
        uTime: { value: 0 },
        // 电影镜头包 S2/S3：镜头光晕 / 击毁白闪 / 震屏
        uSunPos: { value: new THREE.Vector2(-2, -2) },   // 太阳屏幕坐标（-2=屏外）
        uFlare: { value: 0.0 },                          // 光晕强度（太阳入屏才有）
        uFlash: { value: 0.0 },                          // 击毁白闪 0~1
        uThermal: { value: 0.0 },                        // P5-G3 热成像白热单色
        uThermalPolarity: { value: 0.0 },                 // 0=白热，1=黑热；与模式同源
        uThermalMode: { value: 0.0 },                     // 0=白热，1=黑热，2=FLIR绿磷
        uShake: { value: 0.0 },                          // 震屏幅度（UV 偏移）
        // 电影镜头包 M3：体积光叠加（tGod 光柱图 + 强度 + 太阳光色）
        tGod: { value: null },
        uGod: { value: 0.0 },
        uGodCol: { value: new THREE.Vector3(1.0, 0.85, 0.6) },
        tDof: { value: null },
        uDof: { value: 0.0 },
        tDepth: { value: null },
        tAo: { value: null },
        uAoOn: { value: 0.0 },
        uAoFar: { value: 60.0 },
        uNear: { value: 0.05 },
        uFar: { value: 2000.0 },
        uDither: { value: 0.0 },                         // v7-fix：最终输出有序抖动开关（热成像/0.75 档为 0）
      },
      vertexShader: Composer.VS,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tScene, tBloom, tGod, tDof, tDepth, tAo;
        uniform float uExposure, uBloom, uChroma, uGrain, uVign, uTime;
        uniform vec2 uSunPos;
        uniform float uFlare, uFlash, uShake, uGod, uDof, uAoOn, uAoFar, uNear, uFar, uThermal, uThermalPolarity, uThermalMode, uDither;
        uniform vec3 uGodCol;
        ${SAFE_HDR_GLSL}

        // ACES filmic 近似（Narkowicz）
        vec3 aces(vec3 x){
          const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // v7-fix：4×4 Bayer 有序抖动阈值，取值 {0..15}/16（按屏幕像素坐标，逐像素固定、不闪烁）
        float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
        float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }

        void main(){
          vec2 uv = vUv;
          // 震屏（电影镜头包 S3）：击毁冲击的 UV 随机偏移采样整幅画面
          if (uShake > 0.0005) {
            uv += (vec2(hash(vec2(uTime * 61.0, 3.7)), hash(vec2(uTime * 47.0, 9.2))) - 0.5) * uShake;
          }
          vec2 d = uv - 0.5;
          float r2 = dot(d, d);

          // 横向色散：R/B 通道按半径外扩
          float amt = uChroma * 0.0016 * (0.35 + r2);
          vec3 col;
          col.r = texture2D(tScene, uv + d * amt).r;
          col.g = texture2D(tScene, uv).g;
          col.b = texture2D(tScene, uv - d * amt).b;
          col = safeHdr(col);

          // 按 CoC 权重混合半分辨率景深散焦层：对焦区 100% 保留全分辨率锐利，避免整屏 1/4 像素糊。
          if (uDof > 0.005) {
            vec4 dofS = texture2D(tDof, uv);
            col = mix(col, safeHdr(dofS.rgb), clamp(safeUnit(dofS.a) * uDof, 0.0, 1.0));
          }
          // V3 接触阴影（只最高档）：按全分辨率视深做远景遮罩（天空轮廓不出暗边）
          if (uAoOn > 0.5) {
            float zf = uNear * uFar / (uFar - clamp(texture2D(tDepth, uv).x, 0.0, 1.0) * (uFar - uNear));
            float ao = safeUnit(texture2D(tAo, uv).r);
            col *= mix(ao, 1.0, smoothstep(uAoFar * 0.6, uAoFar, zf));
          }

          col += safeHdr(texture2D(tBloom, uv).rgb) * uBloom;

          // 体积光（电影镜头包 M3）：径向光柱按太阳光色叠加在 ACES 前（线性域）。
          // 屏外太阳 / 0.75 档/强度≈0 时跳过，uGod=0 让 final 零开销
          if (uGod > 0.001) {
            col += safeHdr(texture2D(tGod, uv).rgb) * uGod * safeHdr(uGodCol);
          }
          col *= uExposure;

          // 镜头光晕（电影镜头包 S2）：太阳入屏时的各向异性光条 + 光斑链。
          // 在 ACES 之前的线性域叠加（过曝过渡更真实）；太阳屏外 uFlare=0 整段跳过
          if (uFlare > 0.001) {
            vec2 sd = uv - uSunPos;
            float streak = exp(-abs(sd.y) * 90.0) * exp(-abs(sd.x) * 2.2);
            vec2 toC = (vec2(0.5) - uSunPos) * 1.55;
            float ghosts = 0.0;
            for (int i = 1; i <= 3; i++) {
              float fi = float(i);
              vec2 gp = uSunPos + toC * (0.34 * fi);
              float gd = length(uv - gp);
              float gr = 0.045 + 0.026 * fi;
              ghosts += (1.0 - smoothstep(gr * 0.22, gr, gd)) * (0.32 / fi);
            }
            col += vec3(1.0, 0.87, 0.62) * (streak * 0.55 + ghosts * 0.5) * uFlare;
          }

          col = aces(col);

          // 击毁白闪（电影镜头包 S3）：ACES 之后叠加，保证"闪白"不被色调映射压暗
          if (uFlash > 0.002) {
            col = mix(col, vec3(1.0, 0.985, 0.95), clamp(uFlash, 0.0, 1.0) * 0.85);
          }

          // P5-G3 热成像 / 夜视三档区分：白热（高锐冷白）/ 黑热（反相深黑）/ FLIR（军用绿磷+热噪）
          if (uThermal > 0.5) {
            float lt = dot(col, vec3(0.3, 0.59, 0.11));
            float contrast = uThermalMode > 1.5 ? 1.15 : 1.42;
            lt = pow(smoothstep(0.03, 1.02, lt), contrast) * 0.90 + 0.04;
            float n = (hash(uv * 512.0 + vec2(uTime * 19.3, uTime * 7.1)) - 0.5) * 0.022;
            float scan = 0.94 + 0.06 * sin(gl_FragCoord.y * 1.6);
            lt = clamp(mix(lt, 1.0 - lt, clamp(uThermalPolarity, 0.0, 1.0)) + n, 0.02, 1.0);
            vec3 tint = uThermalMode > 1.5 ? vec3(0.56, 1.0, 0.62)
                      : (uThermalPolarity > 0.5 ? vec3(0.96, 0.98, 0.96) : vec3(0.94, 0.97, 1.0));
            col = tint * lt * scan;
          }

          // 暗角
          float v = 1.0 - smoothstep(0.18, 0.86, r2 * 1.55);
          col *= mix(1.0, v, uVign * 0.75);

          // 胶片颗粒
          float g = hash(uv * vec2(1024.0, 1024.0) + uTime) - 0.5;
          col += g * 0.022 * uGrain;

          // 手动 sRGB 编码（渲染器输出设为 Linear，避免二次转换）
          col = max(col, 0.0);
          vec3 srgb = mix(col * 12.92,
                          1.055 * pow(max(col, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055,
                          step(vec3(0.0031308), col));
          // v7-fix：8bit 量化前加 ±0.5/255 量级有序抖动，打散天空渐变色带。
          // 偏移 = (bayer + 1/32 − 0.5)/255 ∈ [−15/32, 15/32]/255，4×4 内 16 值对称、均值严格为 0；
          // 幅度再乘 k = clamp(2·255·min(c, 1−c), 0, 1)，保证 c±偏移 永不越出 [0,1] 被截断 → 亮度均值无偏。
          if (uDither > 0.5) {
            float dq = (bayer4(gl_FragCoord.xy) + 0.03125 - 0.5) / 255.0;
            vec3 dk = clamp(min(srgb, 1.0 - srgb) * 510.0, 0.0, 1.0);
            srgb += dq * dk;
          }
          gl_FragColor = vec4(srgb, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));
  }

  setQuality(q = 1) {
    this.quality = clamp(q, 0.5, 2);
    const P = qualityPreset(q);
    // 级数由 QUALITY_PRESETS 统一定义，避免这里和 05-config 各写一套阈值。
    this.activeLevels = clamp(P.levels, 1, this.levels);
    // M3 体积光 / M2 景深（0.75 性能档关闭整类后处理）
    this.godOn = P.levels >= 4;
    this.ditherOn = P.levels >= 4;   // v7-fix：0.75 性能档不加抖动（行为不变）
    const wantDof = P.levels >= 4;
    this.dofOn = wantDof;
    const wantAo = !!P.ssao && wantDof;
    this.aoOn = wantAo;
    // 修复七（DOF GPU 资源生命周期闭环·原子重建）：depth 状态与目标不符时
    // 原子重建 sceneRT（旧含 depthTexture 附着的 render target 整体 dispose，
    // 新 RT 按档创建带/不带 depth）——JS 字段存在 ≠ framebuffer 已正确重绑；
    // 每代 identity 经 _rtGen 递增暴露（测试据引用变化/代号验证不引用旧对象）
    const hasDepth = !!(this.sceneRT && this.sceneRT.depthTexture);
    const rebuilt = hasDepth !== wantDof;
    if (rebuilt) this._rebuildSceneRT(wantDof);
    if (wantDof) this._ensureDof();
    else this._releaseDof();
    if (wantAo) this._ensureAo();
    else this._releaseAo();
    // v8-g2：重建的场景 RT 是 2×2 占位，已知画布尺寸时立即按原尺寸分配。旧实现依赖调用方
    // 随后 resize()（applyQuality 末尾）——任何只调 setQuality 的路径（自动降档未来改动、
    // 测试、控制台）都会渲染一帧 2×2 放大的糊图，深度纹理也与颜色附件尺寸不符
    if (rebuilt && this.w && this.h && (this.sceneRT.width !== this.w || this.sceneRT.height !== this.h)) {
      this.sceneRT.setSize(this.w, this.h);
      if (this.sceneRT.depthTexture) {
        this.sceneRT.depthTexture.image.width = this.w;
        this.sceneRT.depthTexture.image.height = this.h;
      }
    }
    this._dropStaleRefs();
  }

  _dropStaleRefs() {
    const live = new Set();
    const add = rt => { if (rt) { live.add(rt.texture); if (rt.depthTexture) live.add(rt.depthTexture); } };
    add(this.sceneRT); add(this.dofRT); add(this.aoRT); add(this.aoRT2); add(this.godRT);
    for (const m of this.mips) { add(m.a); add(m.b); }
    for (const q of [this.bright, this.blur, this.copy, this.godRays, this.dofPass, this.final, this.aoPass, this.aoBlur]) {
      const u = q && q.mat && q.mat.uniforms;
      if (!u) continue;
      for (const k in u) {
        const v = u[k] && u[k].value;
        if (v && (v.isRenderTargetTexture || v.isDepthTexture) && !live.has(v)) u[k].value = null;
      }
    }
  }

  // 原子重建 sceneRT（修复七）：dispose 旧 RT（含 depthTexture 附着）后按档
  // 创建新场景 RT（带/不带 depth），并递增代 ID。mips/godRT 独立不受影响。
  _rebuildSceneRT(withDepth) {
    if (this.sceneRT) this.sceneRT.dispose();       // 旧 RT 连同 depth 附件整体释放
    this.sceneRT = new THREE.WebGLRenderTarget(2, 2, { ...this._rtOpts, samples: 4 });
    this._rtGen = (this._rtGen || 0) + 1;
    this.sceneRT.userData = { gen: this._rtGen };
    if (withDepth) {
      this.sceneRT.depthTexture = new THREE.DepthTexture(2, 2);
      this.sceneRT.depthTexture.userData = { gen: this._rtGen };
    }
    this._dofSized = false;
  }

  // 惰性重建 DOF 专属资源（首次或从 0.75 档切回时；depthTexture 已由重建场景带）
  _ensureDof() {
    if (this.dofRT) { this._dofSized = false; return; }
    this.dofRT = new THREE.WebGLRenderTarget(2, 2, { ...this._passOpts, samples: 0 });
    this.dofRT.userData = { gen: this._rtGen || 0 };
    this._dofSized = false;
    if (this.w) this.setSize(this.w, this.h);   // 立即按当前尺寸重建分配
  }
  // 释放 DOF 专属资源（0.75 档：不执行 DOF pass，资源不持续存在；sceneRT 的
  // depth 分离由 _rebuildSceneRT 原子处理）
  _releaseDof() {
    if (this.dofRT) { this.dofRT.dispose(); this.dofRT = null; }
  }

  _ensureAo() {
    if (this.aoRT && this.aoRT2) return;
    const o = { ...this._passOpts, samples: 0 };
    if (!this.aoRT) { this.aoRT = new THREE.WebGLRenderTarget(2, 2, o); this.aoRT.userData = { gen: this._rtGen || 0 }; }
    if (!this.aoRT2) { this.aoRT2 = new THREE.WebGLRenderTarget(2, 2, o); this.aoRT2.userData = { gen: this._rtGen || 0 }; }
    if (this.w) this.setSize(this.w, this.h);
  }
  _releaseAo() {
    if (this.aoRT) { this.aoRT.dispose(); this.aoRT = null; }
    if (this.aoRT2) { this.aoRT2.dispose(); this.aoRT2 = null; }
    this._aoActive = false;
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    this.sceneRT.setSize(w, h);
    this.godRT.setSize(Math.max(1, Math.floor(w / 4)), Math.max(1, Math.floor(h / 4)));
    // DOF 资源只在存在时 resize（0.75 档已释放 → 跳过；恢复档 _ensureDof 重建）
    if (this.dofRT) {
      this.dofRT.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    }
    if (this.aoRT && this.aoRT2) {
      const aw = Math.max(1, Math.floor(w / 2)), ah = Math.max(1, Math.floor(h / 2));
      this.aoRT.setSize(aw, ah); this.aoRT2.setSize(aw, ah);
    }
    if (this.sceneRT.depthTexture) {
      this.sceneRT.depthTexture.image.width = w;
      this.sceneRT.depthTexture.image.height = h;
    }
    for (let i = 0; i < this.levels; i++) {
      const s = 1 << (i + 1);
      const mw = Math.max(1, Math.floor(w / s)), mh = Math.max(1, Math.floor(h / s));
      this.mips[i].a.setSize(mw, mh);
      this.mips[i].b.setSize(mw, mh);
    }
  }

  // 在旧上下文仍拥有释放监听器时清理附件；保留尺寸和画质，恢复时重新分配。
  releaseContextTargets() {
    for (const m of this.mips) { m.a.dispose(); m.b.dispose(); }
    this.sceneRT.dispose();
    this.godRT.dispose();
    if (this.dofRT) this.dofRT.dispose();
    if (this.aoRT) this.aoRT.dispose();
    if (this.aoRT2) this.aoRT2.dispose();
  }

  dispose() {
    this.releaseContextTargets();
    this.bright.dispose(); this.blur.dispose(); this.copy.dispose(); this.godRays.dispose(); this.dofPass.dispose(); this.final.dispose();
    this.aoPass.dispose(); this.aoBlur.dispose();
  }

  // 场景和景深换代，已解绑的辉光与体积光目标由渲染器首次绑定时重新分配。
  rebuildOnContextRestore() {
    const P = qualityPreset(this.quality || 1);
    const wantDof = !!(this.dofOn && P.levels >= 4);
    const wantAo = !!(this.aoOn && P.ssao && wantDof);
    this._rebuildSceneRT(wantDof);
    if (wantDof) {
      this._releaseDof();
      this._ensureDof();
    }
    if (wantAo) {
      this._releaseAo();
      this._ensureAo();
    }
    this._dropStaleRefs();
    if (this.w && this.h) this.setSize(this.w, this.h);
  }

  render(scene, camera, time) {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);
    // renderer.info 每次 render 都会重置，主场景的绘制次数得在这里抓
    this.drawCalls = r.info.render.calls;

    // 合成顺序：sceneSrc 恒定保留全分辨率 sceneRT；DOF 仅计算半分辨率散焦颜色与 CoC 权重 alpha，
    // 在 final pass 里按 CoC 权重混合，随后在线性域叠加 Bloom 与 God Rays。
    this._dofActive = !!(this.dofOn && this.dof > 0.005 && this.dofRT);
    const sceneSrc = this.sceneRT;
    if (this._dofActive) {
      const dp = this.dofPass.mat.uniforms;
      dp.tScene.value = this.sceneRT.texture;
      dp.tDepth.value = this.sceneRT.depthTexture;
      dp.uFocus.value = this.focus;
      dp.uNear.value = camera.near || 0.05;
      dp.uFar.value = camera.far || 6000;
      dp.uTexel.value.set(1 / this.dofRT.width, 1 / this.dofRT.height);
      this.dofPass.render(r, this.dofRT);
    }

    // V3 SSAO（只最高档）：半分辨率遮蔽 + 横/纵深度感知模糊（aoRT→aoRT2→aoRT）。热成像模式跳过
    this._aoActive = !!(this.aoOn && this.aoStrength > 0.001 && this.aoRT && this.aoRT2
                        && this.sceneRT.depthTexture && !this.thermal);
    if (this._aoActive) {
      const au = this.aoPass.mat.uniforms, pe = camera.projectionMatrix.elements;
      au.tDepth.value = this.sceneRT.depthTexture;
      au.uTexel.value.set(1 / this.sceneRT.width, 1 / this.sceneRT.height);
      au.uProj.value.set(pe[0], pe[5]);
      au.uNear.value = camera.near || 0.05; au.uFar.value = camera.far || 6000;
      au.uRadius.value = this.aoRadius;
      au.uAoFar.value = this.aoFar;
      au.uIntensity.value = this.aoStrength;
      this.aoPass.render(r, this.aoRT);
      const bu = this.aoBlur.mat.uniforms;
      bu.uTexel.value.set(1 / this.aoRT.width, 1 / this.aoRT.height);
      bu.tAo.value = this.aoRT.texture;  bu.uDir.value.set(1, 0); this.aoBlur.render(r, this.aoRT2);
      bu.tAo.value = this.aoRT2.texture; bu.uDir.value.set(0, 1); this.aoBlur.render(r, this.aoRT);
    }

    let bloomScale = 1.0;
    if (this.enabled && this.strength > 0.001) {
      // 亮部提取 -> mip0 的 b，横向模糊再读它写 a，避免同一张 RT 既当输入又当输出
      this.bright.mat.uniforms.tDiffuse.value = sceneSrc.texture;
      this.bright.mat.uniforms.uThresh.value = this.uThresh;
      this.bright.mat.uniforms.uKnee.value = this.uKnee;
      this.bright.render(r, this.mips[0].b);

      // 逐级：横向 + 纵向模糊，并把上一级降采样喂给下一级
      for (let i = 0; i < this.activeLevels; i++) {
        const m = this.mips[i];
        const src = i === 0 ? m.b : this.mips[i - 1].b;
        const tw = m.a.width, th = m.a.height;
        const u = this.blur.mat.uniforms;

        u.tDiffuse.value = src.texture;
        u.uDir.value.set(1, 0);
        u.uTexel.value.set(1 / tw, 1 / th);
        this.blur.render(r, m.a);

        u.tDiffuse.value = m.a.texture;
        u.uDir.value.set(0, 1);
        this.blur.render(r, m.b);
      }

      // 加法上采样：保留 mip0.b 已计算的最锐半分辨率辉光层，不再清屏废弃 mip0。
      r.autoClear = false;
      r.setRenderTarget(this.mips[0].b);
      const cu = this.copy.mat.uniforms;
      const top = Math.max(2, this.activeLevels);
      let norm = 1;
      for (let i = 1; i < top; i++) norm += 1 / (i + 1);
      let full = 1;
      for (let i = 1; i < this.levels; i++) full += 1 / (i + 1);
      bloomScale = 0.62 * (norm > 1e-6 ? full / norm : 1) * bloomGainComp(top);
      for (let i = 1; i < top; i++) {
        cu.tDiffuse.value = this.mips[i].b.texture;
        cu.uAmp.value = 1 / (i + 1);
        r.render(this.copy.scene, this.copy.cam);
      }
      r.autoClear = true;
    }

    const f = this.final.mat.uniforms;
    f.tScene.value = sceneSrc.texture;
    f.tBloom.value = this.mips[0].b.texture;
    f.tDof.value = this._dofActive && this.dofRT ? this.dofRT.texture : null;
    f.uDof.value = this._dofActive ? this.dof : 0.0;
    f.tDepth.value = this._aoActive && this.sceneRT.depthTexture ? this.sceneRT.depthTexture : null;
    f.tAo.value = this._aoActive && this.aoRT ? this.aoRT.texture : null;
    f.uAoOn.value = this._aoActive ? 1.0 : 0.0;
    f.uAoFar.value = this.aoFar;
    f.uNear.value = camera.near || 0.05;
    f.uFar.value = camera.far || 6000;
    f.uExposure.value = this.exposure;
    f.uBloom.value = this.enabled ? this.strength * bloomScale : 0.0;
    f.uChroma.value = this.chroma;
    f.uGrain.value = this.grain;
    f.uVign.value = this.vignette;
    // v6-g2：uTime 只喂颗粒/震屏/热噪的 hash(sin(dot)) 噪声，无连续动画依赖。
    // 单调增长的时间让 sin 自变量越来越大，fp32 精度崩坏后颗粒出现条纹/块状图案
    //（长局、移动 GPU 更明显）；回绕到 [0,1000) 保持噪声均匀，回绕瞬间噪声跳变不可见。
    f.uTime.value = Number.isFinite(time) ? time % 1000 : 0;
    // 电影镜头包 S2/S3：光晕 / 白闪 / 震屏（值由 70-app 每帧驱动）
    f.uSunPos.value.copy(this.sunPos);
    f.uFlare.value = this.flare;
    f.uFlash.value = this.flash;
    f.uThermal.value = this.thermal || 0;
    f.uThermalPolarity.value = this.thermalPolarity || 0;
    f.uThermalMode.value = this.thermalMode || 0;
    f.uShake.value = this.shake;
    // v7-fix：有序抖动只在 ≥1 档（4 级辉光）且非热成像/夜视时开启；0.75 档与夜视输出逐位不变
    f.uDither.value = this.ditherOn && !this.thermal ? 1.0 : 0.0;
    // 电影镜头包 M3：体积光——太阳屏内 + 强度阈值 + 画质档门控三者同时满足才
    // 渲染光柱 pass（屏外/0.75 档/强度≈0 时跳过，uGod=0 让 final 零开销）
    const sunOn = this.sunPos.x > -0.15 && this.sunPos.x < 1.15
               && this.sunPos.y > -0.15 && this.sunPos.y < 1.15;   // 与 S2 flare 同余量（低角度太阳贴边仍算屏内）
    this._godActive = !!(this.godOn && this.god > 0.001 && sunOn);
    if (this._godActive) {
      const g = this.godRays.mat.uniforms;
      g.tScene.value = sceneSrc.texture;   // 修复七：God Rays 在已景深场景上提取
      g.uSunPos.value.copy(this.sunPos);
      this.godRays.render(r, this.godRT);
    }
    f.tGod.value = this.godRT.texture;
    f.uGod.value = this._godActive ? this.god : 0;
    f.uGodCol.value.copy(this.godCol);
    this.final.render(r, null);
  }
}

Composer.VS = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
