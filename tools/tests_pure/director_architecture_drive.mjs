// 2026-12 渐进模块化：直接测纯内核，再测旧 HOST 外观的 golden 行为。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const read = name => fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
const campaignCtx = vm.createContext({ HOST: {}, console });
vm.runInContext(read('88-gradecore.js') + '\n' + read('90-campaign.js'), campaignCtx);
const directGrades = [
  [149.999, .5], [150, .5], [100, .4999], [239.999, .35], [240, .35], [419.999, .2], [420, .2],
].map(([elapsed, acc]) => vm.runInContext(`gradeOutcome({elapsed:${elapsed},acc:${acc},fuelPct:100,damage:0,comboMax:1,difficulty:'standard'},GRADECFG).grade`, campaignCtx));
const campaign = campaignCtx.HOST.makeCampaign({ storage: null });
const facade = campaign.grade({ elapsed: 100, acc: .6, fuelPct: 24.9, ammoDry: false, damage: 0, comboMax: 5, difficulty: 'standard' });
const rookie = campaign.grade({ elapsed: 100, acc: .8, fuelPct: 100, ammoDry: false, damage: 0, comboMax: 1, difficulty: 'rookie' });
const custom = campaignCtx.HOST.makeCampaign({ storage: null, cfg: { FUEL_DROP: 10 } })
  .grade({ elapsed: 100, acc: .8, fuelPct: 20, ammoDry: false, damage: 0, comboMax: 1, difficulty: 'standard' });

const gamepadCtx = vm.createContext({ HOST: {}, console });
vm.runInContext(read('94-gamepad-core.js') + '\n' + read('95-gamepad.js'), gamepadCtx);
const normalizers = vm.runInContext(`({
  badButton:_gpBtn('bad'), numberButton:_gpBtn(.6), boolButton:_gpBtn(true),
  axis:[_gpAxis(NaN),_gpAxis(Infinity),_gpAxis(-2),_gpAxis(2)],
  trigger:[_gpTrig(undefined),_gpTrig(-1),_gpTrig(2)],
  inside:_gpShape(.05,-.05,.12,1.5), diagonal:_gpShape(2,2,.12,1.5)
})`, gamepadCtx);
const pad = gamepadCtx.HOST.makeGamepad();
const snap = (x = 0, value = 0) => ({ connected: true, axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, (_, i) => i === 2 ? { pressed: !!x, value } : { pressed: false, value: 0 }) });
const first = pad.sample(snap(1, 1), 0), held = pad.sample(snap(1, 1), 16);
pad.sample(null, 32); const blocked = pad.sample(snap(1, 1), 48);
pad.sample(snap(0, 0), 64); const rearmed = pad.sample(snap(1, 1), 80);
const sensitivity = gamepadCtx.HOST.makeGamepad({ sensitivity: { move: 99, view: -2 } }).state().sens;

console.log(JSON.stringify({ directGrades, facade: { grade: facade.grade, base: facade.base, kept: facade.kept, details: facade.detail.length },
  rookie: { grade: rookie.grade, drops: rookie.drops }, custom: custom.grade, normalizers,
  gamepad: { first: first.intents, held: held.intents, heldCannon: held.held.cannon,
    blocked: blocked.intents, blockedCannon: blocked.held.cannon, rearmed: rearmed.intents, sensitivity } }));
