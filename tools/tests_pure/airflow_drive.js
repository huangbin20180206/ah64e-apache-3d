// 07-airflow 纯逻辑驱动：多 case 输出 JSON 摘要，供 test_airflow.py 断言。
// 用法：node airflow_drive.js [case]（无参跑全部；TDD 红灯时 07 缺失直接抛错）
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const SRC = path.join(root, 'src/app/07-airflow.js');
const src = fs.readFileSync(SRC, 'utf8');
const M = new Function(src + '\nreturn { AirflowModel, airflowSample, AIRFLOW };')();

const fin = v => Number.isFinite(v);
const mag = o => Math.hypot(o.x, o.y, o.z);

const cases = {
  // 确定性：同输入同输出，相邻时刻有变化但有界
  determinism() {
    const m = new M.AirflowModel({ intensity: 1 });
    const a = m.sample(12.5, 10, -20, 8);
    const b = m.sample(12.5, 10, -20, 8, {});
    const c = m.sample(13.5, 10, -20, 8, {});
    return {
      same: a.x === b.x && a.y === b.y && a.z === b.z && a.gust === b.gust,
      diff: (a.x !== c.x || a.y !== c.y || a.z !== c.z),
      bounded: [a, c].every(o => fin(o.x) && fin(o.y) && fin(o.z) && fin(o.gust) && mag(o) < 10),
    };
  },
  // 强度 0 完全关闭：均值+阵风全零
  zero() {
    const m = new M.AirflowModel({ intensity: 0 });
    const o = m.sample(5, 10, 10, 8, {});
    return { x: o.x, y: o.y, z: o.z, gust: o.gust, allZero: o.x === 0 && o.y === 0 && o.z === 0 && o.gust === 0 };
  },
  // 基础风衔接：高空阵风弱，水平风向≈默认基向，风速≈基准
  base() {
    const m = new M.AirflowModel({ intensity: 1 });
    const o = m.sample(7, 0, 0, 50, {});
    const ang = Math.atan2(o.x, o.z);
    let d = Math.abs(ang - M.AIRFLOW.dir);
    if (d > Math.PI) d = 2 * Math.PI - d;
    const h = Math.hypot(o.x, o.z);
    return { angDiff: d, hMag: h, gust: o.gust };
  },
  // 高度整形：近地衰减、高空阵风弱、中空最强
  altshape() {
    const m = new M.AirflowModel({ intensity: 1 });
    const lo = m.sample(9, 5, 5, 0.5, {}), mid = m.sample(9, 5, 5, 8, {}), hi = m.sample(9, 5, 5, 45, {});
    const meanLo = m.sample(9, 5, 5, 0.5, {});
    const meanHi = m.sample(9, 5, 5, 20, {});
    return {
      gustLo: lo.gust, gustMid: mid.gust, gustHi: hi.gust,
      meanLo: Math.hypot(meanLo.x, meanLo.z), meanHi: Math.hypot(meanHi.x, meanHi.z),
    };
  },
  // 峡谷增强：同点开/关峡谷，阵风变大；峡谷中心挪远后与关闭逐位相同
  canyon() {
    const m = new M.AirflowModel({ intensity: 1 });
    const off = m.sample(11, 0, 0, 8, {});
    m.setCanyon({ cx: 0, cz: 0, halfWidth: 10, amp: 2, axis: 'z' });
    const on = m.sample(11, 0, 0, 8, {});
    m.setCanyon({ cx: 400, cz: 400 });
    const far = m.sample(11, 0, 0, 8, {});
    return { off: off.gust, on: on.gust, far: far.gust };
  },
  // 折线峡谷：路径中心增强、路径外不增强，且切换后旧直线设置不残留。
  pathCanyon() {
    const m = new M.AirflowModel({ intensity: 1 });
    m.setCanyon({ cx: 0, cz: 0, halfWidth: 10, amp: 2 });
    m.setCanyon({ amp: 1.8, halfWidth: 5, segments: [
      { ax: 0, az: 0, dx: 0, dz: 20 }, { ax: 0, az: 20, dx: 20, dz: 0 },
    ] });
    const elbow = m.sample(11, 0, 20, 8, {});
    const middle = m.sample(11, 0, 10, 8, {});
    m.setCanyon({ segments: null, amp: 0 });
    const off = m.sample(11, 0, 20, 8, {});
    const far = m.sample(11, 0, 20, 8, {});
    return { on: elbow.gust, middle: middle.gust, off: off.gust, far: far.gust,
      offMatch: elbow.gust > off.gust * 1.5 && middle.gust > off.gust * 1.03 && Math.abs(far.gust - off.gust) < 1e-9 };
  },
  // 输出复用：传 out 返回同一引用；缺省走内部复用对象
  reuse() {
    const m = new M.AirflowModel({ intensity: 1 });
    const out = {};
    const r1 = m.sample(3, 1, 2, 6, out);
    const r2 = m.sample(3, 1, 2, 6);
    const r3 = m.sample(3, 1, 2, 6);
    return { sameOut: r1 === out, shared: r2 === r3, keys: Object.keys(out).sort().join(',') };
  },
  // 极端输入：NaN/无穷/超大全部钳制为有限值，不抛错
  nan() {
    const m = new M.AirflowModel({ intensity: 1 });
    const a = m.sample(NaN, Infinity, -Infinity, NaN, {});
    const b = m.sample(1e12, 1e9, -1e9, 1e9, {});
    const c = m.sample('x', null, undefined, {}, {});
    return {
      a: [a.x, a.y, a.z, a.gust].every(fin),
      b: [b.x, b.y, b.z, b.gust].every(fin),
      c: [c.x, c.y, c.z, c.gust].every(fin),
    };
  },
  // 快照/复位：state 只读快照，reset 回到构造初值
  statereset() {
    const m = new M.AirflowModel({ intensity: 1 });
    const s0 = m.state();
    m.setIntensity(0.3);
    m.setBaseWind(0.5, 3);
    const s1 = m.state();
    const changed = s1.intensity; // 先取值，再篡改快照验只读性
    s1.intensity = 9; s1.canyon.amp = 9; // 篡改快照不应影响内部
    const s2 = m.state();
    m.reset();
    const s3 = m.state();
    return {
      init: s0.intensity, changed,
      snapshotSafe: s2.intensity === 0.3 && s2.canyon.amp === s0.canyon.amp,
      resetOk: s3.intensity === s0.intensity && s3.dir === s0.dir && s3.speed === s0.speed,
    };
  },
  // 纯函数与类一致
  pure() {
    const m = new M.AirflowModel({ intensity: 0.7 });
    const a = m.sample(4.2, -3, 7, 9, {});
    const b = M.airflowSample(4.2, -3, 7, 9, { intensity: 0.7, out: {} });
    return { dx: Math.abs(a.x - b.x), dy: Math.abs(a.y - b.y), dz: Math.abs(a.z - b.z), dg: Math.abs(a.gust - b.gust) };
  },
  // 源码卫生：剥注释/字符串后扫描（注释里提 token 名不算违规，查真实代码）
  meta() {
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
    return {
      noRandom: !/Math\.random|Date\.now|performance\.now|getRandomValues/.test(code),
      noThree: !/THREE/.test(code),
      noDom: !/document|window|addEventListener|getElementById/.test(code),
      hasClass: /class AirflowModel/.test(code),
      hasConstants: !!M.AIRFLOW && fin(M.AIRFLOW.dir) && fin(M.AIRFLOW.speed),
    };
  },
};

const want = process.argv[2];
const out = want ? { [want]: cases[want]() } : Object.fromEntries(Object.entries(cases).map(([k, f]) => [k, f()]));
process.stdout.write(JSON.stringify(out));
