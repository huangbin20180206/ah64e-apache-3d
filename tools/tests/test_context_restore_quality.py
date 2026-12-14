"""在实际 WebGL 上下文丢失和恢复后检查画质切换、帧缓冲和最终合成。"""
import hashlib
import json
from pathlib import Path

import pw_harness as H


def run(pg):
    pg.wait_for_function('() => window.__dbg?.apache && document.getElementById("loading").classList.contains("done")', timeout=60000)
    index = Path(__file__).resolve().parents[2] / 'dist/index.html'
    digest = hashlib.sha256(index.read_bytes()).hexdigest()
    assert hashlib.sha256(pg.request.get(H.BASE + '/index.html').body()).hexdigest() == digest
    rows = []
    stale_handles = []
    pg.on('console', lambda msg: stale_handles.append(msg.text) if 'does not belong to this context' in msg.text else None)
    for level in ['1', '0.75']:
        pg.evaluate('''level => {
          const select = document.getElementById('sel-quality');
          select.value = level; select.dispatchEvent(new Event('change'));
          const c = __dbg.composer, gl = __dbg.renderer.getContext();
          const ext = gl.getExtension('WEBGL_lose_context');
          if (!ext) throw Error('当前浏览器没有 WEBGL_lose_context');
          window.__restoreProbe = {ext, gen: c._rtGen, scene: c.sceneRT, dof: c.dofRT, depth: c.sceneRT.depthTexture};
          gl.canvas.addEventListener('webglcontextrestored', () => { __restoreProbe.restored = true; }, {once: true});
          ext.loseContext();
        }''', level)
        pg.wait_for_function("() => __dbg.renderer.getContext().isContextLost() && document.getElementById('loading').dataset.error", timeout=15000)
        pg.evaluate('() => __restoreProbe.ext.restoreContext()')
        pg.wait_for_function('''() => __restoreProbe.restored && !__dbg.renderer.getContext().isContextLost()
          && document.getElementById('loading').classList.contains('done') && __dbg.composer._rtGen > __restoreProbe.gen''', timeout=60000)
        assert pg.evaluate('''() => {
          const c = __dbg.composer, p = __restoreProbe;
          return c.sceneRT !== p.scene && (!p.dof || c.dofRT !== p.dof) && (!p.depth || c.sceneRT.depthTexture !== p.depth);
        }''')
        for quality in [level, '0.75' if level == '1' else '1', level]:
            state = pg.evaluate('''q => {
              const s = document.getElementById('sel-quality');
              s.value = q; s.dispatchEvent(new Event('change'));
              const {composer:c, renderer:r, W} = __dbg, gl = r.getContext();
              c.dof = 0.5;
              c.render(W.scene, W.camera, __dbg.S.time);
              const targets = [c.sceneRT, c.godRT, c.dofRT, ...c.mips.flatMap(m => [m.a, m.b])].filter(Boolean);
              const complete = targets.every(t => {
                r.setRenderTarget(t);
                return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
              });
              r.setRenderTarget(null);
              const f = c.final.mat.uniforms;
              return {quality:c.quality, generation:c._rtGen, targets:targets.length, complete,
                scene:f.tScene.value === c.sceneRT.texture, bloom:f.tBloom.value === c.mips[0].b.texture,
                dof:!!c.dofRT, depth:!!c.sceneRT.depthTexture, dofBound:f.tDof.value === (c.dofRT?.texture || null),
                drawCalls:c.drawCalls, error:gl.getError()};
            }''', quality)
            assert state['quality'] == float(quality) and state['drawCalls'] > 0 and state['error'] == 0, state
            assert state['complete'] and state['scene'] and state['bloom'] and state['dofBound'], state
            assert state['dof'] == state['depth'] == (quality == '1'), state
            rows.append(state)
    pg.screenshot(path=H.output_path('restored.jpg'), quality=86)
    assert not stale_handles, stale_handles[:3]
    Path(H.output_path('restore.json')).write_text(json.dumps({'index_sha256': digest, 'cycles': rows}, indent=2), encoding='utf-8')


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=240)
