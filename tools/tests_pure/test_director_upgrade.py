"""制作人级全面升级与复核修复专项纯测（无需浏览器，真实源码加载）。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_director_upgrade_contracts():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

// 1. 复核修复 I-2：HOST.dialogs.close() 忽略非可聚焦 body 并清理不可见残留焦点
{
  const blurred = [];
  const focused = [];
  const hiddenBtn = {
    isConnected: true, disabled: false, tagName: 'BUTTON', tabIndex: 0,
    closest: () => null, getClientRects: () => [], getAttribute: () => null,
    blur() { blurred.push('hidden'); },
    focus() { focused.push('hidden'); },
  };
  const pauseBtn = {
    isConnected: true, disabled: false, tagName: 'BUTTON', tabIndex: 0,
    closest: () => null, getClientRects: () => [{ width: 44, height: 44 }], getAttribute: () => null,
    focus() { focused.push('pause'); },
  };
  const body = { isConnected: true, tagName: 'BODY', closest: () => null, getClientRects: () => [{ width: 1280, height: 800 }], getAttribute: () => null };
  const dlg = { setAttribute() {}, querySelectorAll: () => [], contains: el => el === hiddenBtn };
  const doc = { activeElement: body };
  const ctx = vm.createContext({
    document: doc,
    getComputedStyle: () => ({ visibility: 'visible' }),
    queueMicrotask: () => {},
  });
  vm.runInContext(read('src/app/01-host.js') + '; this.HOST = HOST;', ctx);
  ctx.HOST.dialogs.open(dlg, { returnFocus: pauseBtn });
  doc.activeElement = hiddenBtn;
  ctx.HOST.dialogs.close(dlg);
  assert.deepEqual(focused, ['pause'], 'document.body 不可聚焦，应回落至 returnFocus');
}

// 2. 复核修复 I-3：weaponReadiness('hf') 在 limited_ammo 与 show 下区分文案
{
  const HOST = {};
  const ctx = vm.createContext({ HOST });
  vm.runInContext(read('src/app/65-weapons.js') + '; this.WeaponRig = WeaponRig;', ctx);
  const node = { visible: true };
  const rig = Object.assign(Object.create(ctx.WeaponRig.prototype), {
    hfAmmo: 8, _hfOff: true, hfList: [node], launched: new Set(),
  });
  HOST.S = { app: 'play', _mission: { variant: 'limited_ammo' } };
  assert.equal(rig.weaponReadiness('hf').action, '本任务无法维修，切换可用武器');
  HOST.S = { app: 'show', _mission: null };
  assert.equal(rig.weaponReadiness('hf').action, '使用机务面板检修或切换可用武器');
}

// 3. 支柱 1：40-post 全分辨率景深合成 & mip0 保留 & 30-world 世界空间法线 & 60-model 径向 vR
{
  const postSrc = read('src/app/40-post.js');
  assert.match(postSrc, /vec3 safeHdr\(vec3 x\)/);
  assert.match(postSrc, /gl_FragColor = vec4\(safeHdr\(col\), k\)/);
  assert.match(postSrc, /const sceneSrc = this\.sceneRT;/);
  assert.match(postSrc, /if \(uDof > 0\.005\)/);
  assert.match(postSrc, /dp\.uFar\.value = camera\.far \|\| 6000/);
  assert.doesNotMatch(postSrc, /r\.setRenderTarget\(this\.mips\[0\]\.b\);\s*r\.clear\(\);/);

  const worldSrc = read('src/app/30-world.js');
  assert.match(worldSrc, /vNormal = normalize\(mat3\(modelMatrix\) \* vec3\(-dx, -dy, 1\.0\)\)/);

  const hudSrc = read('src/app/70-hud.js');
  assert.doesNotMatch(hudSrc, /composer\.godCol\.copy\(/);
  assert.match(hudSrc, /composer\.godCol\.set\(W\.sun\.color\.r,\s*W\.sun\.color\.g,\s*W\.sun\.color\.b\)/);

  const modelSrc = read('src/app/60-model.js');
  assert.match(modelSrc, /float rNorm = clamp\(\(vR - uInner\) \/ max\(0\.001, uOuter - uInner\)/);
}

// 4. 支柱 3：FPV 切航线巡航不再调用 exitNormalized() 砸回地面
{
  const sortieSrc = read('src/app/70-sortie.js');
  assert.doesNotMatch(sortieSrc, /fp\.exitNormalized\(\)/);
  assert.match(sortieSrc, /if \(fp && fp\.active\) \{ fp\.exit\(\); FLY\.userAlt = null; \}/);
}

// 5. 支柱 3：高炮命中标志拆分、实景战损量纲缩放、战术雷达实体键对齐、FARP .rtb-active
{
  const targetsSrc = read('src/app/16-targets.js');
  assert.match(targetsSrc, /tr\.willHit = rnd\(\) < this\._burstHitP/);
  assert.match(targetsSrc, /if \(tr\.willHit && !tr\.hitDone && curDist < 1\.0\)/);

  const startSrc = read('src/app/70-start.js');
  assert.match(startSrc, /function damageSystemDelta\(hitDelta, deltaDmg, hitSrc\)/);
  assert.match(startSrc, /hitSrc !== 'collision'/);

  const weaponsSrc = read('src/app/65-weapons.js');
  assert.match(weaponsSrc, /const hudLocked = !!tgtRef;/);
  assert.match(weaponsSrc, /!hudLocked && this\.enemyAir/);
  assert.match(weaponsSrc, /this\.narrative\.hitTest\(/);

  const hudSrc = read('src/app/70-hud.js');
  assert.match(hudSrc, /air\.list \|\| air\.targets/);
  assert.match(hudSrc, /enemyAir\.units/);
  assert.match(hudSrc, /fEl\.classList\.add\('rtb-active'\)/);
  assert.match(hudSrc, /S\._mission\.deployment\.home/);

  const fpSrc = read('src/app/46-fpview.js');
  assert.match(fpSrc, /fpHeadingTapeLayout/);
}

// 6. 支柱 4：空间音频正反符号与相机 -Z 前向、SFX 总线独立+卷积混响、BPF 去 4x 错误
{
  const ctx = vm.createContext({
    mulberry32: () => () => 0.5,
    clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
    window: {},
    rnd: () => 0.5,
  });
  vm.runInContext(read('src/app/18-audio.js') + '; this.RotorAudio = RotorAudio;', ctx);
  const a = new ctx.RotorAudio();
  a.setListener({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, true);
  const front = a._spatialPan({ x: 0, y: 0, z: -10 }, { x: 0, y: 0, z: 0 });
  const rear = a._spatialPan({ x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 0 });
  const right = a._spatialPan({ x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  assert.ok(front.front > 0.9, '相机正前方 -Z 应为正前向');
  assert.ok(rear.front < -0.9, '相机后方 +Z 应为负后向');
  assert.ok(right.pan > 0.9, '相机右侧 +X 应右偏');
  const audioSrc = read('src/app/18-audio.js');
  assert.match(audioSrc, /const bpf = 19\.3 \* spin;/);
  assert.match(audioSrc, /this\.sfxBus = ctx\.createGain\(\)/);
  assert.match(audioSrc, /this\.sfxConvolver = ctx\.createConvolver\(\)/);
}

// 7. 支柱 5：构建与拓扑共用清单，数字前缀排序由清单加载器唯一执行
{
  const buildSrc = read('build.mjs'), manifestSrc = read('tools/app_manifest.mjs');
  assert.match(buildSrc, /const APP_MANIFEST = loadAppManifest\(ROOT\)/);
  assert.match(buildSrc, /const files = APP_MANIFEST\.files/);
  assert.match(manifestSrc, /parseInt\(a,\s*10\) - parseInt\(b,\s*10\)/);
  // v8-g4：同名前缀用码点比较，不随 ICU/区域设置变化
  assert.doesNotMatch(manifestSrc, /localeCompare/);
}

console.log('ALL_DIRECTOR_UPGRADE_PURE_CONTRACTS_OK');
"""
    res = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=30)
    assert res.returncode == 0, res.stdout + res.stderr
    assert 'ALL_DIRECTOR_UPGRADE_PURE_CONTRACTS_OK' in res.stdout
