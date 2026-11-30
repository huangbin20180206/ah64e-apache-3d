// ============================================================
// nightvision_drive.js — 94-nightvision.js 纯逻辑测试驱动器（node 桩，无浏览器）
// ============================================================
// 用法：node nightvision_drive.js （无参数，一次输出全部场景 JSON）
// 被测文件缺失/抛异常即非零退出（TDD 红灯）。
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');

const SRC_PATH = path.join(__dirname, '..', '..', 'src', 'app', '94-nightvision.js');
const SRC = fs.readFileSync(SRC_PATH, 'utf8');
const HOST = {};
new Function('HOST', SRC + '\n;void HOST;')(HOST);
const makeNightVision = HOST.makeNightVision;
if (typeof makeNightVision !== 'function') {
  console.error('HOST.makeNightVision 未注册');
  process.exit(1);
}

// 基准热目标：发动机级热源、近距、黑夜、晴朗、无遮挡、 hot 面向观察者
function mkT(over) {
  return Object.assign({
    temp: 70, dist: 20, ambient: 0.2, rain: 0, fog: 0, cover: 0, facing: 1,
  }, over || {});
}

const out = {};

// 1. 模式循环：off → flir → whitehot → blackhot → off → flir
{
  const m = makeNightVision();
  const seq = [m.state().mode];
  for (let i = 0; i < 5; i++) seq.push(m.cycle());
  out.cycle = seq;
}

// 2. 非法模式钳制为 off
{
  const m = makeNightVision();
  out.illegal = [
    m.setMode('xxx'), m.setMode(null), m.setMode(123),
    m.setMode('FLIR'), m.setMode(undefined),
  ];
  out.illegalFinal = m.state().mode;
}

// 3. off 恒零 + update 无热目标
{
  const m = makeNightVision();
  const v = m.visibility(mkT());
  m.update(0.05, { targets: [mkT(), mkT({ temp: 90, dist: 5 })] });
  out.off = { vis: v, n: m.state().n, mode: m.state().mode };
}

// 4. 温度单调：发动机(70℃) > 人体(37℃) > 冷机(12℃)
{
  const m = makeNightVision();
  m.setMode('flir');
  out.temp = [
    m.visibility(mkT({ temp: 70 })),
    m.visibility(mkT({ temp: 37 })),
    m.visibility(mkT({ temp: 12 })),
  ];
}

// 5. 距离衰减：近 > 远；极远 ≈ 0
{
  const m = makeNightVision();
  m.setMode('whitehot');
  out.dist = [
    m.visibility(mkT({ dist: 5 })),
    m.visibility(mkT({ dist: 100 })),
    m.visibility(mkT({ dist: 1e6 })),
  ];
}

// 6. 环境亮度：白天(1) >= 黑夜(0)，都在范围内
{
  const m = makeNightVision();
  m.setMode('blackhot');
  out.ambient = [m.visibility(mkT({ ambient: 1 })), m.visibility(mkT({ ambient: 0 }))];
}

// 7. 雨雾衰减：晴 > 暴雨；晴 > 浓雾
{
  const m = makeNightVision();
  m.setMode('flir');
  out.weather = [
    m.visibility(mkT()),
    m.visibility(mkT({ rain: 1 })),
    m.visibility(mkT({ fog: 1 })),
  ];
}

// 8. 掩体/朝向：无遮挡 > 强遮挡；hot 面 > 冷背
{
  const m = makeNightVision();
  m.setMode('flir');
  out.cover = [
    m.visibility(mkT({ cover: 0 })),
    m.visibility(mkT({ cover: 0.9 })),
    m.visibility(mkT({ facing: 1 })),
    m.visibility(mkT({ facing: 0 })),
  ];
}

// 9. 0/NaN 防御：不抛异常，结果恒在 0..1
{
  const m = makeNightVision();
  m.setMode('whitehot');
  let threw = false;
  let vals = [];
  try {
    vals = [
      m.visibility({}),
      m.visibility({ temp: NaN, dist: NaN, ambient: NaN, rain: NaN, fog: NaN, cover: NaN, facing: NaN }),
      m.visibility({ temp: 0, dist: 0, ambient: 0, rain: 0, fog: 0, cover: 0, facing: 0 }),
      m.visibility(null),
      m.visibility({ temp: Infinity, dist: -5 }),
    ];
    m.update(NaN, { targets: [mkT({ temp: NaN }), null, {}] });
    m.update(-1, null);
  } catch (e) { threw = true; }
  out.nan = { threw, vals, n: m.state().n };
}

// 10. 重置/切换无残留
{
  const m = makeNightVision();
  m.setMode('whitehot');
  m.update(0.05, { targets: [mkT(), mkT({ temp: 60 })] });
  const nBefore = m.state().n;
  m.setMode('off');                       // 切 off 清热表
  const nAfterOff = m.state().n;
  m.setMode('flir');
  m.update(0.05, { targets: [mkT()] });
  const nRefill = m.state().n;
  m.reset();                              // reset 回 off + 清空
  out.reset = { nBefore, nAfterOff, nRefill, mode: m.state().mode, n: m.state().n };
}

// 11. 快照隔离：篡改 state() 返回值不影响内部
{
  const m = makeNightVision();
  m.setMode('flir');
  m.update(0.05, { targets: [mkT()] });
  const s1 = m.state();
  const modeBefore = s1.mode, nBefore = s1.n, heatBefore = s1.hot.length ? s1.hot[0].heat : -1;
  s1.mode = 'HACKED';
  s1.n = 999;
  if (s1.hot.length) s1.hot[0].heat = -999;
  s1.hot.push({ ref: {}, heat: 999 });
  const s2 = m.state();
  out.snapshot = {
    modeBefore, nBefore, heatBefore,
    modeAfter: s2.mode, nAfter: s2.n,
    heatAfter: s2.hot.length ? s2.hot[0].heat : -1,
    lenAfter: s2.hot.length,
  };
}

// 12. 确定性：双实例同输入同输出；重复 update 一致
{
  const a = makeNightVision(), b = makeNightVision();
  a.setMode('flir'); b.setMode('flir');
  const va = a.visibility(mkT({ temp: 55, dist: 33 }));
  const vb = b.visibility(mkT({ temp: 55, dist: 33 }));
  const ctx = { targets: [mkT(), mkT({ temp: 40, dist: 50 })] };
  const h1 = a.update(0.05, ctx).map(e => e.heat);
  const h2 = a.update(0.05, ctx).map(e => e.heat);
  out.determin = { va, vb, h1, h2 };
}

// 13. update 热表：对象引用 + heat，供材质/传感器显示层消费
{
  const m = makeNightVision();
  m.setMode('flir');
  const t1 = mkT(), t2 = mkT({ temp: 15, dist: 500, cover: 1 });  // 第二个几乎不可见
  const hot = m.update(0.05, { targets: [t1, t2] });
  out.hotlist = {
    kinds: hot.map(e => typeof e.heat),
    inRange: hot.every(e => e.heat >= 0 && e.heat <= 1),
    keepsRef: hot.length > 0 && hot[0].ref === t1,
    n: hot.length,
  };
}

process.stdout.write(JSON.stringify(out));
