# -*- coding: utf-8 -*-
import sys, os, base64, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pw_harness as H

def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.HOST && __dbg.W)", timeout=60000)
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
        const first = signature(), unchanged = theater.apply(deployment) === false;
        theater.dispose(); theater.apply(deployment);
        found[profile] = { identity: state.visualIdentity, markers: state.routeMarkers, height: theater.groundHeightAt(420, 180),
          unchanged, deterministic: JSON.stringify(first) === JSON.stringify(signature()), batches: state.batches };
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
    assert len({state['identity'] for state in result['found'].values()}) == len(profiles)
    assert result['disposed']['profile'] is None
    assert result['disposed']['routeMarkers'] == 0
    assert result['roots'] == 0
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
    with open(H.output_path('visual_identity.json'), 'w', encoding='utf-8') as evidence:
        json.dump(result, evidence, ensure_ascii=False, indent=2)
    print('visual identity: six profiles have bounded markers; ground query and disposal pass')

H.guarded_main(run, hard_timeout=120)
