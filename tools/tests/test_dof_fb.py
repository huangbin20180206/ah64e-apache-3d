# -*- coding: utf-8 -*-
"""真实景深像素回归：受控深度层、同机位同时间、非退化样本。

本文件可直接替换 tools/tests/test_dof_fb.py；FPV 接线由 test_dof.py 覆盖。
近景和远景由真实三维平面与程序化棋盘生成，完整经过产品 Composer。
"""
import base64
import io
import json
import math
from pathlib import Path
import sys

from PIL import Image

ROOT = next(p for p in Path(__file__).resolve().parents
            if (p / 'tools/tests/pw_harness.py').is_file())
sys.path.insert(0, str(ROOT / 'tools/tests'))
import pw_harness as H


def roi_stats(img, box):
    """越界直接失败，禁止 PIL 用补黑像素制造测试信号。"""
    assert len(box) == 4 and all(math.isfinite(v) for v in box), ('非法区域', box)
    box = tuple(int(v) for v in box)
    left, top, right, bottom = box
    width, height = img.size
    assert 0 <= left < right <= width and 0 <= top < bottom <= height, ('区域越界', box, img.size)
    assert right - left >= 16 and bottom - top >= 16, ('区域过小', box)
    crop = img.crop(box).convert('L')
    px = list(crop.getdata())
    w, h = crop.size
    count = len(px)
    mean = sum(px) / count
    variance = sum((v - mean) ** 2 for v in px) / count
    # 相邻像素差平方对棋盘边缘的高频变化敏感，避免只测大色块亮度差。
    # 景深目标为半分辨率，按两像素原生采样尺度测边缘，避免亚像素相位左右结果。
    stride = 2
    energy = sum((px[y*w+x+stride] - px[y*w+x]) ** 2 for y in range(h) for x in range(w-stride))
    energy += sum((px[(y+stride)*w+x] - px[y*w+x]) ** 2 for y in range(h-stride) for x in range(w))
    energy /= h * (w - stride) + (h - stride) * w
    # 焦点边缘用总对比度，避免半分辨率线性重采样的边缘展宽被平方误判。
    edge = sum(abs(px[y*w+x+1] - px[y*w+x]) for y in range(h) for x in range(w-1))
    edge += sum(abs(px[(y+1)*w+x] - px[y*w+x]) for y in range(h-1) for x in range(w))
    edge /= h * (w - 1) + (h - 1) * w
    bright = sum(v > 220 for v in px)
    return {'var': variance, 'hf': energy, 'edge': edge, 'mean': mean, 'range': max(px)-min(px),
            'hi': bright/count, 'hi_count': bright, 'pixels': count}


def check_pair(on, off, boxes):
    assert on.size == off.size, ('截图尺寸不同', on.size, off.size)
    stats = {name: {'on': roi_stats(on, box), 'off': roi_stats(off, box)}
             for name, box in boxes.items()}
    for name in ('fg', 'bg'):
        for state in ('on', 'off'):
            sample = stats[name][state]
            assert sample['range'] >= 12 and sample['var'] > 4 and sample['hf'] > 0.2, (
                '缺少有效纹理，拒绝纯色或全黑样本', name, state, sample)
    high_off, high_on = stats['hi']['off'], stats['hi']['on']
    assert high_off['hi_count'] >= 32 and high_off['hi'] >= 0.01, ('缺少高亮正样本', high_off)
    assert high_on['hi_count'] >= 16, ('开启景深后无高亮信号', high_on)
    fg, bg = stats['fg'], stats['bg']
    assert bg['on']['hf'] < bg['off']['hf'] * 0.75, ('背景高频能量未显著下降', bg)
    assert bg['on']['var'] < bg['off']['var'] * 0.75, ('背景方差未显著下降', bg)
    assert fg['on']['edge'] > fg['off']['edge'] * 0.5, ('焦点边缘对比度丢失', fg)
    assert fg['on']['var'] > fg['off']['var'] * 0.5, ('焦点纹理过度散焦', fg)
    assert high_on['hi'] >= high_off['hi'] * 0.5, ('高亮像素占比骤降', high_on, high_off)
    return stats


def must_reject(label, action):
    try:
        action()
    except AssertionError:
        return
    raise AssertionError('反证样本被错误接受：' + label)


def run(pg):
    pg.wait_for_function("() => !!(window.__dbg && __dbg.composer && __dbg.composer.copy && __dbg.W)", timeout=60000)
    capture = pg.evaluate(r"""() => {
      const d = __dbg, c = d.composer, r = c.renderer;
      if (!c.dofRT || !c.sceneRT.depthTexture) throw new Error('景深资源不存在，请用正常画质运行');
      const template = c.copy.scene.children.find(o => o.isMesh && o.geometry && o.material);
      if (!template) throw new Error('未找到后处理平面模板');
      const scene = new d.W.scene.constructor();
      const camera = d.W.camera.clone();
      camera.position.set(0, 0, 0); camera.quaternion.set(0, 0, 0, 1);
      camera.up.set(0, 1, 0); camera.zoom = 1; camera.clearViewOffset();
      const canvas = r.domElement, width = canvas.width, height = canvas.height;
      camera.aspect = width / height; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      const fields = ['enabled','strength','exposure','chroma','grain','vignette','flare',
        'flash','thermal','thermalPolarity','shake','god','godOn','dof','dofOn','focus',
        'drawCalls','_dofActive','_godActive'];
      const saved = fields.map(key => [key, c[key], Object.prototype.hasOwnProperty.call(c, key)]);
      const target = r.getRenderTarget(), autoClear = r.autoClear;
      // Composer 会写 uniform，包括原地修改向量；保存值和引用，清理时一并恢复。
      const uniformSaved = [];
      for (const pass of ['dofPass','bright','blur','copy','final','godRays']) {
        for (const uniform of Object.values(c[pass].mat.uniforms)) {
          const original = uniform.value;
          const copied = original && !original.isTexture && typeof original.clone === 'function'
            ? original.clone() : null;
          uniformSaved.push({ uniform, original, copied });
        }
      }
      const owned = [];
      function plane(x, z, w, h, foreground) {
        const mesh = template.clone();
        mesh.geometry = template.geometry.clone();
        mesh.material = template.material.clone();
        owned.push(mesh);
        const material = mesh.material;
        material.uniforms = {};
        material.defines = {};
        material.vertexShader = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
        material.fragmentShader = foreground
          ? 'precision highp float; varying vec2 vUv; void main(){ float k=mod(floor(vUv.x*20.0)+floor(vUv.y*20.0),2.0); gl_FragColor=vec4(vec3(mix(0.04,0.55,k)),1.0); }'
          : 'precision highp float; varying vec2 vUv; void main(){ float k=mod(floor(vUv.x*200.0)+floor(vUv.y*125.0),2.0); vec3 col=vec3(mix(0.04,0.35,k)); if(vUv.x>0.74 && vUv.x<0.82 && vUv.y>0.72 && vUv.y<0.80) col=vec3(8.0); gl_FragColor=vec4(col,1.0); }';
        material.depthTest = true; material.depthWrite = true; material.transparent = false;
        material.blending = 1; // NormalBlending：复制模板原本使用加法混合，场景平面需正常覆盖
        material.toneMapped = false; material.needsUpdate = true;
        mesh.position.set(x, 0, z); mesh.quaternion.set(0, 0, 0, 1); mesh.scale.set(w/2, h/2, 1);
        mesh.visible = true; mesh.frustumCulled = false;
        scene.add(mesh);
        return mesh;
      }
      try {
        const tangent = Math.tan(camera.fov*Math.PI/360);
        const bgHeight = 2*tangent*140*1.03, bgWidth = bgHeight*camera.aspect;
        plane(0, -140, bgWidth, bgHeight, false);
        plane(-6, -30, 10, 10, true);
        scene.updateMatrixWorld(true);
        Object.assign(c, { enabled: true, strength: 0.62, exposure: 1,
          chroma: 0, grain: 0, vignette: 0, flare: 0, flash: 0, thermal: 0,
          thermalPolarity: 0, shake: 0, god: 0, godOn: false, dof: 0.85, dofOn: true, focus: 30 });
        function screen(x, y, z) {
          const p = camera.position.clone().set(x,y,z).project(camera);
          if (![p.x,p.y,p.z].every(Number.isFinite) || p.z <= -1 || p.z >= 1) throw new Error('场景投影非法');
          return [(p.x*0.5+0.5)*width, (-p.y*0.5+0.5)*height];
        }
        const upper = screen(-10,4,-30), lower = screen(-2,-4,-30);
        const boxes = {
          fg: [Math.ceil(upper[0]),Math.ceil(upper[1]),Math.floor(lower[0]),Math.floor(lower[1])],
          bg: [Math.ceil(width*0.62),Math.ceil(height*0.42),Math.floor(width*0.90),Math.floor(height*0.76)],
          hi: [Math.ceil(width*0.68),Math.ceil(height*0.11),Math.floor(width*0.90),Math.floor(height*0.36)]
        };
        // 单次 evaluate 内没有逻辑步进或 rAF 插入，时间与相机严格相同。
        c.render(scene,camera,0);
        if (!c._dofActive) throw new Error('景深开启路径未激活');
        const on = canvas.toDataURL('image/png');
        c.dofOn = false; c.render(scene,camera,0);
        if (c._dofActive) throw new Error('景深关闭路径未退出');
        const off = canvas.toDataURL('image/png');
        return { on, off, boxes, diagnostics: { width,height,fov:camera.fov,aspect:camera.aspect,
          near:camera.near,far:camera.far,focus:c.focus,foregroundDepth:30,backgroundDepth:140,
          dofSize:[c.dofRT.width,c.dofRT.height],
          uClear:c.dofPass.mat.uniforms.uClear.value,uFade:c.dofPass.mat.uniforms.uFade.value } };
      } finally {
        for (const mesh of owned) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
        for (const [key,value,exists] of saved) { if (exists) c[key]=value; else delete c[key]; }
        for (const {uniform,original,copied} of uniformSaved) {
          if (copied && typeof original.copy === 'function') original.copy(copied);
          uniform.value=original;
        }
        r.autoClear=autoClear; r.setRenderTarget(target);
      }
    }""")
    images = {}
    for state in ('on', 'off'):
        raw = base64.b64decode(capture[state].split(',', 1)[1])
        Path(H.output_path('dof_' + state + '.png')).write_bytes(raw)
        images[state] = Image.open(io.BytesIO(raw)).convert('L')
    boxes = capture['boxes']
    print('景深场景/区域诊断：', json.dumps({'scene': capture['diagnostics'], 'boxes': boxes}, ensure_ascii=False))
    # 反证必须由实际测量函数拒绝；同张图尤其不能冒充散焦生效。
    must_reject('越界区域', lambda: roi_stats(images['off'], (0,0,images['off'].width+1,32)))
    must_reject('全黑', lambda: check_pair(Image.new('L', images['off'].size,0), images['off'],boxes))
    must_reject('纯色', lambda: check_pair(Image.new('L', images['off'].size,100), images['off'],boxes))
    must_reject('相同图像无散焦差异', lambda: check_pair(images['off'],images['off'],boxes))
    no_highlight = images['off'].copy()
    no_highlight.paste(80, tuple(boxes['hi']))
    must_reject('空高亮正样本', lambda: check_pair(images['on'],no_highlight,boxes))
    stats = check_pair(images['on'],images['off'],boxes)
    print('景深像素测量：', json.dumps(stats, ensure_ascii=False))
    print('真实帧景深断言通过：背景散焦、焦点保持、高亮保留及五项反证')


if __name__ == '__main__':
    H.guarded_main(run, hard_timeout=240)
    print('PASS')
