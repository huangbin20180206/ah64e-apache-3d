"""审查中确认的问题的最小回归：伤害缩放、FPV 布局和触屏面板断点。"""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_review_risk_regressions():
    script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');
const extract = (src, name) => {
  const re = new RegExp('function ' + name + '\\s*\\([^)]*\\)\\s*\\{');
  const match = re.exec(src);
  assert.ok(match, name + ' helper missing');
  let depth = 1, i = match.index + match[0].length;
  for (; i < src.length && depth; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') depth--;
  }
  return src.slice(match.index, i);
};

const start = read('src/app/70-start.js');
const scale = new Function(extract(start, 'damageSystemDelta') + '; return damageSystemDelta;')();
assert.equal(scale(2, 2, 'collision'), 2, '岩壁擦碰不得套用战斗损伤映射');
assert.equal(scale(1, 1, 'aa'), 6.5, '真实战斗增量保留 6.5 映射');
assert.equal(scale(10, undefined, 'other'), 10, '两参数测试契约保留原值');

const fp = read('src/app/46-fpview.js');
const layout = new Function(extract(fp, 'fpHeadingTapeLayout') + '; return fpHeadingTapeLayout;')();
const nav = { left: 395, right: 655, top: 90, bottom: 143, width: 260, height: 53 };
const shortLandscape = layout(667, 375, nav);
const tapeRect = { left: 667 / 2 - shortLandscape.tapeW / 2,
  right: 667 / 2 + shortLandscape.tapeW / 2,
  top: shortLandscape.tapeY - 36, bottom: shortLandscape.tapeY + 10 };
assert.ok(tapeRect.right <= nav.left || tapeRect.left >= nav.right ||
  tapeRect.bottom <= nav.top || tapeRect.top >= nav.bottom,
  '667x375 航向带整体矩形不得与 sortie 导航矩形交叠');
assert.equal(shortLandscape.tapeY, 74,
  '仅水平投影交叠、纵向间隔足够时，不应把航向带推入导航栏');

const mode = read('src/app/70-appmode.js');
const autoHide = new Function(extract(mode, 'shouldAutoHideControlPanel') + '; return shouldAutoHideControlPanel;')();
assert.equal(autoHide(390, true), true, '窄屏玩法应收起控制面板');
assert.equal(autoHide(768, true), true, '竖向/中等触屏设备仍收起控制面板');
assert.equal(autoHide(844, true), false, '大屏触控设备不应因 coarse 指针自动收起面板');
assert.equal(autoHide(1366, true), false, '触屏笔记本保留大屏面板');
assert.equal(autoHide(390, false), true, '窄视口无触屏时仍按窄屏规则收起');

const post = read('src/app/40-post.js');
assert.match(post, /float safeUnit\(float x\)/,
  'DOF alpha 需要对 NaN/Inf/越界值作有限范围保护');
assert.match(post, /safeUnit\(dofS\.a\) \* uDof/,
  '最终合成的 CoC 权重必须经过 safeUnit');
console.log('REVIEW_RISK_REGRESSIONS_OK');
"""
    result = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True,
                            text=True, encoding='utf-8', timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
    assert 'REVIEW_RISK_REGRESSIONS_OK' in result.stdout
