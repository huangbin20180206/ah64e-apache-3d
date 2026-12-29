// v8_g3_drive.js — v8-g3：倒计时取整、跨局瞬态清理、失败原因兜底（切出真实函数体求值）
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = process.env.V8_ROOT || path.join(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, 'src', 'app', f), 'utf8');
const fnSrc = (src, name) => {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return '';
  return src.slice(i, src.indexOf('\n}\n', i) + 2);
};
const M = read('70-mission.js');
const out = {};
// ① 倒计时
const fmt = new Function(fnSrc(M, 'fmtMissionTime') + '\n' + fnSrc(M, 'fmtMissionLeft') +
  '\nreturn typeof fmtMissionLeft === "function" ? fmtMissionLeft : (t => fmtMissionTime(Math.max(0, t)));')();
out.left = [0.9, 59.2, 60, 0, -3, NaN].map(fmt);
// v10：上游 340f3a1 把进度面板改成固定节点，剩余时间统一由 left 变量供给；
// 断言 left 走 fmtMissionLeft，且四个变体分支都用 left 写“剩余时间”。
const panelUsesLeft = /const left = fmtMissionLeft\(missionTimeout\(\) - el\)/.test(M)
  ? (M.match(/'剩余时间', left\)/g) || []).length : 0;
out.panelUsesLeft = panelUsesLeft;
// ② 跨局瞬态
const S = { _crack: 1, _redStrobe: 1, _emi: 1, _backupRadarUntil: 9, _battlefieldEvent: 'x', _hitstop: 1, _slowmo: 1.3, _flash: 0.7, _shake: 1.4 };
const cls = new Set(['on']);
const HOST = { killcam: null, radio: { curP: 3, until: 1e9, hideT: 4, el: { classList: { remove: c => cls.delete(c) } } } };
new Function('S', 'HOST', 'narrative', fnSrc(M, '_resetScenarioTransientFx') + '\n_resetScenarioTransientFx();')(S, HOST, null);
out.fx = [S._slowmo, S._flash, S._shake];
out.radio = [HOST.radio.curP, HOST.radio.until, HOST.radio.hideT, cls.has('on')];
// ③ 失败原因兜底：切出 reasonTxt 表达式
const fm = fnSrc(M, 'failMission');
const expr = fm.slice(fm.indexOf('const reasonTxt ='), fm.indexOf(';', fm.indexOf("reason === 'detected'")) + 1);
const reasonOf = r => new Function('reason', 'm', 'fmtMissionTime', 'missionTimeout', 'AIRSUP_KILLS',
  expr + '\nreturn reasonTxt;')(r, { variant: 'standard' }, () => '5:00', () => 300, 6);
out.reasonFailed = reasonOf('failed');
out.reasonConvoy = reasonOf('convoy');
// ④ 设施击毁宿主槽位
out.hostSlots = /HOST\.refreshTargetHud\s*=/.test(read('70-app.js')) && /HOST\.replayRecord\s*=\s*replayRecord/.test(read('70-replay.js'))
  && /HOST\.refreshTargetHud\(\)/.test(read('70-loop.js'));
console.log(JSON.stringify(out));
