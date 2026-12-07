// 多输入源持续状态的真实源码回归，不创建渲染器。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const ctx = vm.createContext({ document: {}, addEventListener() {}, setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync(path.join(root, 'src/app/01-host.js'), 'utf8') + '\nthis.HOST = HOST;', ctx);
const make = ctx.HOST.makeHeldInputs;
assert.equal(typeof make, 'function', '宿主必须提供多源持续输入合并');
const input = make(['w', 'gun']);
for (const first of ['keyboard', 'touch', 'gamepad']) {
  for (const second of ['keyboard', 'touch', 'gamepad']) {
    if (first === second) continue;
    input.clear();
    input.set(first, 'w', true);
    input.set(second, 'w', false);
    assert.equal(input.state.w, true, '中立输入不能覆盖其他来源');
    input.set(second, 'w', true);
    input.set(first, 'w', false);
    assert.equal(input.state.w, true, '释放一个来源不能清掉另一个');
    input.clear(second);
    assert.equal(input.state.w, false, '最后一个来源释放后归零');
  }
}
input.state.w = true;
input.set('gamepad', 'w', false);
assert.equal(input.state.w, true, '保留既有直接写入接口');
input.clear();
assert.equal(input.state.w, false, '全量复位清掉直接输入');
input.set('keyboard', 'gun', true);
input.set('gamepad', 'gun', true);
input.clearKey('gun');
assert.equal(input.state.gun, false, '武器安全释放清掉所有来源');
input.set('gamepad', 'gun', false);
assert.equal(input.state.gun, false, '已释放来源不得复活旧按住态');
// 测试真实武器类的输入接口，绕开与输入无关的模型/粒子构造。
vm.runInContext(fs.readFileSync(path.join(root, 'src/app/65-weapons.js'), 'utf8') + '\nthis.WeaponRig = WeaponRig;', ctx);
const rig = Object.create(ctx.WeaponRig.prototype);
rig._triggers = make(['gun', 'rocket']);
for (const [weapon, property] of [['gun', 'gunOn'], ['rocket', 'rocketOn']]) {
  rig.setTrigger('keyboard', weapon, true);
  rig.setTrigger('gamepad', weapon, false);
  assert.equal(rig[property], true);
  rig.setTrigger('gamepad', weapon, true);
  rig.setTrigger('keyboard', weapon, false);
  assert.equal(rig[property], true);
  rig.setTrigger('gamepad', weapon, false);
  assert.equal(rig[property], false);
  rig.setTrigger('touch', weapon, true);
  rig[property] = false;
  assert.equal(rig[property], false);
  rig.setTrigger('gamepad', weapon, false);
  assert.equal(rig[property], false);
}
console.log('多源驾驶、武器合并和安全释放通过');
