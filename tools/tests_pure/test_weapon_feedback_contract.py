from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[2]


def test_weapon_readiness_and_terrain_outcome_contract():
    script = r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const source = fs.readFileSync('src/app/65-weapons.js', 'utf8');
const names = ['weaponReadiness', 'emitTerrainOutcome'];
const functions = names.map(name => {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' must be implemented');
  let depth = 0, opened = false, end = start;
  for (; end < source.length; end++) {
    if (source[end] === '{') { depth++; opened = true; }
    else if (source[end] === '}' && opened && --depth === 0) { end++; break; }
  }
  return source.slice(start, end);
}).join('\n');
const context = vm.createContext({ HOST: { weaponReloadHint: () => '按 V 装填' } });
vm.runInContext(source + '\nthis.WeaponRig = WeaponRig;', context);
const makeRig = (overrides = {}) => Object.assign(Object.create(context.WeaponRig.prototype), {
  gunAmmo: 1200, rocketAmmo: 38, hfAmmo: 8,
  barrel: { visible: true }, pod: { visible: true },
  hfList: Array.from({length: 8}, () => ({visible:true})), launched: new Set(),
  _jam: false, _hfOff: false, _terrainOutcomeAt: -Infinity, onShotOutcome: null
}, overrides);
let rig = makeRig();
assert.equal(rig.weaponReadiness('gun').state, 'ready');
rig.barrel.visible = false; assert.equal(context.weaponReadiness.call(rig, 'gun').state, 'unmounted');
rig = makeRig({gunAmmo:0}); assert.equal(context.weaponReadiness.call(rig, 'gun').state, 'empty');
rig = makeRig({_jam:true}); assert.equal(context.weaponReadiness.call(rig, 'gun').state, 'jammed');
assert.equal(context.weaponReadiness.call(rig, 'rk').state, 'ready', 'gun jam must not gate rockets');
rig = makeRig({_hfOff:true}); assert.equal(context.weaponReadiness.call(rig, 'hf').state, 'offline');
rig = makeRig({hfAmmo:0, hfList:Array.from({length:8},()=>({visible:false})), launched:new Set()});
assert.equal(context.weaponReadiness.call(rig, 'hf').state, 'unmounted', 'compensated no-HF loadout is unmounted');
const spent = {visible:false};
rig = makeRig({hfAmmo:0, hfList:[spent], launched:new Set([spent])});
assert.equal(context.weaponReadiness.call(rig, 'hf').state, 'empty', 'spent HF stations remain distinguishable');
rig = makeRig({onShotOutcome: event => events.push(event)});
const events = [];
assert.equal(context.emitTerrainOutcome.call(rig, 'rk', 1), true);
assert.equal(context.emitTerrainOutcome.call(rig, 'hf', 2), true);
assert.equal(context.emitTerrainOutcome.call(rig, 'gun', 3), true);
assert.equal(context.emitTerrainOutcome.call(rig, 'gun', 3.1), false);
assert.equal(context.emitTerrainOutcome.call(rig, 'gun', 3.49), false);
assert.equal(context.emitTerrainOutcome.call(rig, 'gun', 3.51), true);
assert.equal(context.emitTerrainOutcome.call(rig, 'gun', 3.99), false);
assert.deepEqual(events.map(e => [e.weapon,e.kind,e.at]), [
  ['rk','terrain-blocked',1], ['hf','terrain-blocked',2], ['gun','terrain-blocked',3], ['gun','terrain-blocked',3.51]
]);
const out = {}; assert.equal(context.weaponReadiness.call(rig, 'rk', out), out);
// 真实HUD函数：节点查找与写入在稳定状态不再执行，布局属性一旦读即失败。
let writes=0, reads=0;
const dom = {};
for (const id of ['weapon-feedback','ready-gun','ready-rk','ready-hf']) {
  const node={dataset:new Proxy({}, {set(o,k,v){writes++;o[k]=v;return true;}})};
  for(const key of ['textContent','title','hidden']) Object.defineProperty(node,key,{get(){return this['_'+key];},set(v){writes++;this['_'+key]=v;}});
  Object.defineProperty(node,'offsetWidth',{get(){throw new Error('layout read');}});
  node.getBoundingClientRect=()=>{throw new Error('layout read');}; dom[id]=node;
}
context.S={app:'show',time:10}; context.rig=rig;
context.UI=id=>{reads++;return dom[id];};
const hud=fs.readFileSync('src/app/70-hud.js','utf8');
vm.runInContext(hud.slice(0,hud.indexOf('function _hudKey(')),context);
context._tickWeaponFeedback(); const baseline={writes,reads};
for(let i=0;i<100;i++)context._tickWeaponFeedback();
assert.deepEqual({writes,reads},baseline,'steady readiness must not write or query DOM');
context.HOST.weaponFeedback.outcome({weapon:'rk',kind:'terrain-blocked',at:10});
assert.equal(dom['weapon-feedback'].hidden,false);
context.S.time=10.79;context._tickWeaponFeedback();assert.equal(dom['weapon-feedback'].hidden,false);
context.S.time=10.8;context._tickWeaponFeedback();assert.equal(dom['weapon-feedback'].hidden,true);
context.HOST.weaponFeedback.clear();context._tickWeaponFeedback();
rig._jam=true;context._tickWeaponFeedback();assert.equal(dom['ready-gun'].dataset.state,'jammed');
assert.equal(dom['weapon-feedback'].hidden,false);
context.HOST.weaponFeedback.clear();assert.equal(dom['weapon-feedback'].hidden,true);
"""
    result = subprocess.run(['node', '-e', script], cwd=ROOT, text=True, encoding='utf-8', capture_output=True)
    assert result.returncode == 0, result.stdout + result.stderr


def test_hf_offline_action_respects_existing_mission_repair_rule():
    script = r"""
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const HOST={};
const context=vm.createContext({HOST});
vm.runInContext(fs.readFileSync('src/app/65-weapons.js','utf8')+'\nthis.WeaponRig=WeaponRig;',context);
const node={visible:true};
const rig=Object.assign(Object.create(context.WeaponRig.prototype),{
  hfAmmo:8,_hfOff:true,hfList:[node],launched:new Set()
});
const snapshot=()=>JSON.stringify({ammo:rig.hfAmmo,offline:rig._hfOff,visible:node.visible,launched:rig.launched.size});
for(const variant of [undefined,'standard','limited_ammo']){
  if(variant===undefined)delete HOST.S;
  else HOST.S={_mission:{variant}};
  const before=snapshot(),result=rig.weaponReadiness('hf');
  assert.equal(result.state,'offline');
  assert.equal(result.action,variant==='limited_ammo'?'本任务无法维修，切换可用武器':'返场检修武器系统');
  assert.equal(snapshot(),before,'readiness must preserve all firing gates and ammo');
}
"""
    result = subprocess.run(['node', '-e', script], cwd=ROOT, text=True, encoding='utf-8', capture_output=True)
    assert result.returncode == 0, result.stdout + result.stderr
