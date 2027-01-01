# -*- coding: utf-8 -*-
import sys, os, base64, json, re, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

PHYSICS = """() => {
  const theater = __dbg.HOST.theater, found = {};
  for (const profile of ['outpost', 'delta', 'mine', 'canyon', 'rail', 'reservoir']) {
    theater.apply({ profile, seed: 417, offset: { x: 420, z: 180 },
      center: { x: 420, z: 150 }, home: { x: 0, z: 0 }, rally: { x: 420, z: 110 } });
    const heights = [], occlusion = [], collision = [];
    for (let x = 180; x <= 660; x += 24) for (let z = 24; z <= 444; z += 21) {
      heights.push(theater.groundHeightAt(x, z));
      occlusion.push(theater.occluded(x, 3, z, 420, 3, 180));
      const F = { x, z, alt: 0, state: 'hover' };
      collision.push({ event: theater.collide(F, 0.1), x: F.x, z: F.z, alt: F.alt });
    }
    found[profile] = { heights, occlusion, collision };
  }
  theater.dispose(); return found;
}"""

BUDGET = """() => {
  const theater = __dbg.HOST.theater, found = {};
  for (const profile of ['outpost', 'delta', 'mine', 'canyon', 'rail', 'reservoir']) {
    theater.apply({ profile, seed: 417, offset: { x: 420, z: 180 },
      center: { x: 420, z: 150 }, home: { x: 0, z: 0 }, rally: { x: 420, z: 110 } });
    const root = __dbg.W.scene.children.find(o => o.name === '战区-' + profile);
    // 只数路线标记的材质角色，避免历史地标/道路几何变化污染增量预算。
    const merged = root.children.filter(o => o.isMesh && !o.geometry.index && o.geometry.attributes.color);
    if (merged.length !== 1) throw new Error('静态合并批次定位失败: ' + profile);
    const mesh = merged[0], pos = mesh.geometry.attributes.position, role = mesh.geometry.attributes.materialRole;
    let routeTriangles = 0;
    if (role) for (let i = 0; i < pos.count; i += 3) {
      const rx = role.getX(i), ry = role.getY(i);
      if (rx > 0.95 || ry > 0.2) routeTriangles++;
    }
    found[profile] = { triangles: pos.count / 3, routeTriangles,
      batches: theater.state().batches, markers: theater.state().routeMarkers || 0 };
  }
  theater.dispose(); return found;
}"""

def baseline_physics(pg):
    # 单独页面只替换原战区模块，运行同 seed、同采样点和同碰撞序列的历史实现。
    source = subprocess.check_output(['git', 'show', '12b45e1:src/app/31-theater.js'], encoding='utf-8')
    baseline = H.browser.new_page()
    errors = []
    baseline.on('pageerror', lambda error: errors.append(str(error)))
    def replace_theater(route):
        response = route.fetch()
        body, count = re.subn(r'HOST.makeTheater = function \(W\) \{.*?\n\};', lambda _: source, response.text(), count=1, flags=re.S)
        assert count == 1, '基线注入未找到 theater 模块'
        route.fulfill(response=response, body=body)
    try:
        baseline.route(re.compile(r'.*/\?nocine=1&nocut=1$'), replace_theater)
        baseline.goto(H.BASE + '/?nocine=1&nocut=1', wait_until='domcontentloaded')
        baseline.wait_for_function('() => !!(window.__dbg && __dbg.HOST.theater)', timeout=60000)
        result = { 'physics': baseline.evaluate(PHYSICS), 'budget': baseline.evaluate(BUDGET) }
        assert not errors, errors
        return result
    finally:
        baseline.close()

def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.HOST && __dbg.W)", timeout=60000)
    baseline = baseline_physics(pg)
    old_physics, new_physics = baseline['physics'], pg.evaluate(PHYSICS)
    assert old_physics == new_physics, '相同 seed 的地形、遮挡或碰撞结果偏离 12b45e1'
    candidate_budget, budget_summary = pg.evaluate(BUDGET), {}
    triangles_per_marker = { 'outpost': 36, 'delta': 48, 'mine': 48, 'canyon': 36, 'rail': 48, 'reservoir': 48 }
    for profile, candidate in candidate_budget.items():
        before = baseline['budget'][profile]
        added_triangles = candidate['routeTriangles']
        delta_batches = candidate['batches'] - before['batches']
        assert candidate['markers'] == 24, ('固定标记预算 fixture 失效', profile, candidate)
        assert added_triangles == candidate['markers'] * triangles_per_marker[profile], ('标记三角形增量异常', profile, before, candidate)
        assert 0 < added_triangles <= 1152, ('新增三角形超过固定上限', profile, added_triangles)
        assert delta_batches == 0, ('标记新增绘制批次', profile, before, candidate)
        budget_summary[profile] = { 'baseline': before, 'candidate': candidate,
          'addedTriangles': added_triangles, 'addedBatches': delta_batches, 'triangleLimit': 1152 }
        print('geometry budget %s: route triangles=%d (<=1152); batches %d -> %d (+%d)' %
          (profile, added_triangles, before['batches'], candidate['batches'], delta_batches))
    physics_summary = {profile: { 'heightSamples': len(data['heights']), 'occlusionSamples': len(data['occlusion']),
      'collisionSamples': len(data['collision']), 'nonzeroHeights': sum(h > 0 for h in data['heights']),
      'blockedRays': sum(data['occlusion']), 'strikes': sum(c['event'] == 'strike' for c in data['collision']) }
      for profile, data in new_physics.items()}
    result = pg.evaluate("""() => {
      const theater = __dbg.HOST.theater, W = __dbg.W;
      const profiles = ['outpost', 'delta', 'mine', 'canyon', 'rail', 'reservoir'];
      const found = {};
      const signature = () => { let vertices = 0, checksum = 0;
        const root = W.scene.children.find(o => o.name.startsWith('战区-'));
        for (const mesh of root.children.filter(o => o.isMesh && o.geometry.attributes.color)) {
          const positions = mesh.geometry.attributes.position.array;
          vertices += positions.length;
          for (let i = 0; i < positions.length; i += 31) checksum += positions[i];
        }
        return { vertices, checksum }; };
      for (const profile of profiles) {
        const deployment = { profile, seed: 417, offset: { x: 420, z: 180 },
          center: { x: 420, z: 150 }, home: { x: 0, z: 0 }, rally: { x: 420, z: 110 } };
        theater.apply(deployment);
        const state = theater.state();
        const merged = W.scene.children.find(o => o.name === '战区-' + profile).children.find(o => o.geometry?.attributes.materialRole);
        const roles = [...new Set(Array.from(merged.geometry.attributes.materialRole.array).map(n => +n.toFixed(2)))];
        const first = signature(), unchanged = theater.apply(deployment) === false;
        theater.dispose(); theater.apply(deployment);
        found[profile] = { identity: state.visualIdentity, markers: state.routeMarkers, height: theater.groundHeightAt(420, 180),
          unchanged, deterministic: JSON.stringify(first) === JSON.stringify(signature()), batches: state.batches, roles };
      }
      theater.dispose();
      return { found, disposed: theater.state(), roots: W.scene.children.filter(o => o.name.startsWith('战区-')).length };
    }""");
    profiles = ['outpost', 'delta', 'mine', 'canyon', 'rail', 'reservoir']
    assert set(result['found']) == set(profiles)
    for profile, state in result['found'].items():
        assert state['identity'], ('missing identity', profile, state)
        assert 1 <= state['markers'] <= 24, ('marker budget', profile, state)
        assert isinstance(state['height'], (int, float)), ('ground height changed', profile, state)
        assert state['unchanged'] and state['deterministic'], ('rebuild changed', profile, state)
        assert state['batches'] <= 5, ('extra draw batches', profile, state)
        assert all(value in state['roles'] for value in [0.98, 0.46, 0.28]), ('材质粗糙度/金属度角色缺失', profile, state)
    assert len({state['identity'] for state in result['found'].values()}) == len(profiles)
    assert result['disposed']['profile'] is None
    assert result['disposed']['routeMarkers'] == 0
    assert result['roots'] == 0
    # D7：战区地形细节法线（只读检查；不新增批次、不改既有断言）
    normal_info = pg.evaluate("""() => {
      const theater = __dbg.HOST.theater;
      theater.apply({ profile: 'outpost', seed: 417, offset: { x: 420, z: 180 },
        center: { x: 420, z: 150 }, home: { x: 0, z: 0 }, rally: { x: 420, z: 110 } });
      const root = __dbg.W.scene.children.find(o => o.name === '战区-outpost');
      const terrain = root.children.find(o => o.isMesh && o.material && o.material.userData && o.material.userData.theaterDetail);
      const mat = terrain.material;
      const sh = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <normal_fragment_maps>\\nvViewPosition;' };
      mat.onBeforeCompile(sh, null);
      const tex = sh.uniforms.uThNormal && sh.uniforms.uThNormal.value;
      let stats = null;
      if (tex && tex.image && tex.image.getContext) {
        const cv = tex.image, x = cv.getContext('2d'), d = x.getImageData(0, 0, cv.width, cv.height).data;
        let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bSum = 0, n = 0;
        for (let i = 0; i < cv.width * cv.height; i++) {
          const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
          rMin = Math.min(rMin, r); rMax = Math.max(rMax, r);
          gMin = Math.min(gMin, g); gMax = Math.max(gMax, g);
          bSum += b; n++;
        }
        stats = { w: cv.width, h: cv.height, rMin, rMax, gMin, gMax, bMean: bSum / n };
      }
      const info = { hasTex: !!(tex && tex.isTexture), cacheKey: mat.customProgramCacheKey(),
        normalFlag: !!(mat.userData && mat.userData.theaterNormal),
        injected: sh.fragmentShader.includes('uThNormal') && sh.fragmentShader.includes('normal = normalize((viewMatrix'),
        vertexInjected: sh.vertexShader.includes('vThNrmP = (modelMatrix'),
        batches: theater.state().batches, strength: sh.uniforms.uThNrmAmt ? sh.uniforms.uThNrmAmt.value : null, stats };
      theater.dispose();
      return info;
    }""")
    assert normal_info['hasTex'] and normal_info['normalFlag'], normal_info
    assert 'theater-detail-v1|theater-normal-v1' in normal_info['cacheKey'], normal_info
    assert normal_info['injected'] and normal_info['vertexInjected'], normal_info
    assert normal_info['batches'] == 4, ('法线不应新增批次', normal_info)
    assert normal_info['stats'] and normal_info['stats']['w'] == 256 and normal_info['stats']['h'] == 256, normal_info
    ns = normal_info['stats']
    assert ns['rMax'] - ns['rMin'] > 30 and ns['gMax'] - ns['gMin'] > 30, ('法线贴图 R/G 起伏不足', ns)
    assert ns['bMean'] > 200, ('法线贴图 B 通道应偏高', ns)
    print('D7 terrain normal map: %s, r %d..%d g %d..%d bMean %.1f' % (
        normal_info['cacheKey'], ns['rMin'], ns['rMax'], ns['gMin'], ns['gMax'], ns['bMean']))
    # 直接渲染当前战区到既有画布并同帧取像，保留六种轮廓的真实画面供人工验收。
    for profile in profiles:
        data = pg.evaluate("""profile => {
          __dbg.HOST.theater.apply({ profile, seed: 417, offset: { x: 420, z: 180 },
            center: { x: 420, z: 150 }, home: { x: 0, z: 0 }, rally: { x: 420, z: 110 } });
          const camera = __dbg.orbit.cam.clone(); camera.position.set(460, 32, 56); camera.lookAt(420, 0, 123);
          __dbg.renderer.render(__dbg.W.scene, camera);
          return __dbg.renderer.domElement.toDataURL('image/png').split(',')[1];
        }""", profile)
        with open(H.output_path('shot_visual_identity_' + profile + '.png'), 'wb') as image:
            image.write(base64.b64decode(data))
    pg.evaluate('__dbg.HOST.theater.dispose()')
    # 正式任务入口保留原天气、地形与地标，只在测试页内存解锁并移动观察机位。
    pg.evaluate("""() => { const B=__dbg; B.progress._mem.allUnlocked=true;
      document.querySelector('#hint-close')?.click(); B.HOST.appMode.set('play');
      document.querySelector('#levelmap .lm-close')?.click(); }""")
    missions = []
    for level in ['4-2', '5-2']:
        assert pg.evaluate('id => __dbg.startLevel(id)', level), ('正式任务未启动', level)
        pg.evaluate("""() => { document.querySelector('.kc-dismiss')?.click();
          const B=__dbg, d=B.mission.deployment, F=B.FLY, orbit=B.orbit;
          B.beginMission(); F.state='hover'; F.alt=26; F.x=d.rally.x; F.z=d.rally.z; B.S.running=true; B.S.spin=1;
          orbit.target.set(d.rally.x, 2, d.rally.z); orbit.tTarget.copy(orbit.target);
          orbit.theta=orbit.tTheta=0.55; orbit.phi=orbit.tPhi=1.1; orbit.dist=orbit.tDist=80; orbit.auto=false; orbit.fly=null;
          if (!document.querySelector('#panel').classList.contains('hide')) document.querySelector('#btn-panel').click();
        }""")
        H.step(pg, 0.4)
        pg.screenshot(path=H.output_path('shot_visual_identity_mission_' + level + '.png'))
        missions.append(pg.evaluate("""() => ({ id: __dbg.mission.levelId, env: __dbg.S.env,
          weather: __dbg.weather.state().mode, theater: __dbg.HOST.theater.state() })"""))
    assert missions[0]['env'] == 'night' and missions[0]['theater']['profile'] == 'rail'
    assert missions[1]['theater']['profile'] == 'reservoir'
    with open(H.output_path('visual_identity.json'), 'w', encoding='utf-8') as evidence:
        json.dump({**result, 'baseline': '12b45e1', 'physicsEqual': True, 'physics': physics_summary,
          'geometryBudget': budget_summary, 'missions': missions}, evidence, ensure_ascii=False, indent=2)
    print('visual identity: six profiles have bounded markers; ground query and disposal pass')

H.guarded_main(run, hard_timeout=180)
