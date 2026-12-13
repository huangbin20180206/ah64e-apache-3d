# Steam / PC 产品方向与首轮实施设计

日期：2026-12-03

## 产品定位

将项目定位为“战役型轻模拟直升机战术动作游戏”：玩家驾驶 AH-64E，在战役任务中观察威胁、选择高度与武器、完成目标并根据结算改善下一次行动。卖点是具有战术选择的阿帕奇单人战役，同时保留比硬核飞行模拟更容易上手的控制与训练路径。

## 方案比较

1. **硬核模拟优先**：提升系统深度并追求飞行模拟真实性。优点是垂直品类清晰；代价是飞行模型、设备支持、内容和验证都要大幅投入，现有战役动作结构需要调整。
2. **战役型轻模拟/战术动作（推荐）**：复用现有关卡、训练、手柄、夜视和战场系统，优先打磨第一小时、操作设置、关卡节奏与稳定发行。风险较低，也能用短试玩验证玩家是否认可核心循环。
3. **3D 展示/体验优先**：继续突出模型、镜头与环境效果。开发成本较低，但难以建立长线单人战役的购买理由。

## 分期方案

1. **PC 操作基础（本轮）**：支持修改常用键盘操作，保存到本机，支持冲突检测和恢复默认；键鼠与现有手柄映射并行。
2. **首章试玩切片**：围绕训练与首批战役任务，压缩模式入口，明确任务目标、完成条件、奖励和重玩路径；通过外部试玩观察首次任务完成率、首次成功用时和中途退出点。
3. **PC 发行验证**：形成可离线运行的 Windows 构建；验证分辨率、输入焦点、存档持久性、加载失败恢复和主流手柄。
4. **Steam 上市准备**：试玩构建和宣传素材达到可验证质量后再建立 Coming Soon 页面，收集试玩反馈与愿望单；后续根据真实试玩数据决定是否扩展内容。

## 本轮编码边界

- 新增纯逻辑键位模型，采用 KeyboardEvent.code，默认映射与当前操作一致。
- 提供键位设置、冲突提示、取消捕获和恢复默认；保存到 localStorage。
- 将第一人称飞行轴键及主要交互/武器键接入模型；不改变手柄映射、伤害、武器平衡和任务规则。
- 新增纯逻辑回归；构建后运行语法、纯逻辑和相关浏览器回归。

## 验收标准

- 默认键位行为保持一致。
- 修改键位后，新键立即生效，旧键不再触发该动作；浏览器重载后设置仍保留。
- 不允许两个动作绑定同一键；冲突时原设置不变。
- 恢复默认后键位与本轮默认表完全一致。
- 设置捕获期间不应驾驶或发射武器。
*** Add File: apache_web-main/src/app/96-keybindings.js
// ============================================================
// 96-keybindings.js — PC 键盘操作映射与本机持久化（纯逻辑）
// ============================================================
'use strict';
const KEY_BINDING_DEFAULTS = Object.freeze({
  rotor: 'Space', takeoff: 'KeyT', fpv: 'KeyC',
  forward: 'KeyW', backward: 'KeyS', turnLeft: 'KeyA', turnRight: 'KeyD',
  strafeLeft: 'KeyZ', strafeRight: 'KeyE', climb: 'KeyR', descend: 'KeyQ',
  gun: 'KeyG', rocket: 'KeyX', hellfire: 'KeyF', reload: 'KeyV',
  chaff: 'KeyJ', hoist: 'KeyK', nightVision: 'KeyO', flare: 'KeyY',
});
const KEY_BINDING_LABELS = Object.freeze({
  rotor: '启动 / 关停旋翼', takeoff: '起飞 / 降落', fpv: '第一人称驾驶',
  forward: '向前飞', backward: '向后飞', turnLeft: '左转', turnRight: '右转',
  strafeLeft: '左侧飞', strafeRight: '右侧飞', climb: '上升', descend: '下降',
  gun: '机炮（按住）', rocket: '火箭（按住）', hellfire: '发射地狱火',
  reload: '重新装填', chaff: '投放干扰弹', hoist: '绞车救援',
  nightVision: '切换夜视', flare: '发射照明弹',
});
const KEY_BINDING_STORAGE = 'ah64_keyboard_bindings_v1';
const KEY_BINDING_BLOCKED = new Set(['Escape', 'Tab', 'Enter', 'Backspace', 'Delete', 'F1', 'F5', 'F11', 'F12',
  'AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);
function keyBindingCodeAllowed(code) {
  return typeof code === 'string' && !KEY_BINDING_BLOCKED.has(code)
    && /^(Space|Key[A-Z]|Digit[0-9]|Numpad[0-9]|F(?:[2-4]|[6-9]|1[0-2])|Arrow(?:Up|Down|Left|Right)|Page(?:Up|Down)|Home|End|Insert|Minus|Equal|Bracket(?:Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote|Numpad(?:Add|Subtract|Multiply|Divide))$/.test(code);
}
function keyBindingDisplay(code) {
  if (code === 'Space') return '空格';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return '小键盘 ' + code.slice(6);
  const names = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PageUp: 'Page Up', PageDown: 'Page Down',
    Home: 'Home', End: 'End', Insert: 'Insert', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Backslash: '反斜杠', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '反引号',
    NumpadAdd: '小键盘 +', NumpadSubtract: '小键盘 -', NumpadMultiply: '小键盘 *', NumpadDivide: '小键盘 /' };
  return names[code] || code;
}
class KeyBindingsModel {
  constructor(opts) {
    opts = opts || {};
    this._storage = opts.storage || null;
    if (!this._storage) { try { this._storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) {} }
    this._bindings = Object.assign({}, KEY_BINDING_DEFAULTS);
    this._capture = null;
    this._load();
  }
  _load() {
    if (!this._storage) return;
    try {
      const saved = JSON.parse(this._storage.getItem(KEY_BINDING_STORAGE) || 'null');
      if (!saved || saved.version !== 1 || !saved.bindings || typeof saved.bindings !== 'object') return;
      const next = Object.assign({}, KEY_BINDING_DEFAULTS);
      for (const action of Object.keys(KEY_BINDING_DEFAULTS)) {
        const code = saved.bindings[action];
        if (code != null && keyBindingCodeAllowed(code)) next[action] = code;
      }
      const used = new Set();
      for (const action of Object.keys(next)) { if (used.has(next[action])) return; used.add(next[action]); }
      this._bindings = next;
    } catch (e) {}
  }
  _save() {
    if (!this._storage) return false;
    try { this._storage.setItem(KEY_BINDING_STORAGE, JSON.stringify({ version: 1, bindings: this._bindings })); return true; }
    catch (e) { return false; }
  }
  get(action) { return this._bindings[action] || null; }
  actionForCode(code) { for (const action of Object.keys(this._bindings)) if (this._bindings[action] === code) return action; return null; }
  label(action) { return KEY_BINDING_LABELS[action] || action; }
  display(action) { return keyBindingDisplay(this.get(action) || ''); }
  list() { return Object.keys(KEY_BINDING_DEFAULTS).map(action => ({ action, label: this.label(action), code: this.get(action), display: this.display(action) })); }
  isInterceptedCode(code) {
    for (const action of Object.keys(KEY_BINDING_DEFAULTS)) {
      if (KEY_BINDING_DEFAULTS[action] === code && this._bindings[action] !== code) return true;
      if (this._bindings[action] === code && KEY_BINDING_DEFAULTS[action] !== code) return true;
    }
    return false;
  }
  bind(action, code) {
    if (!Object.prototype.hasOwnProperty.call(KEY_BINDING_DEFAULTS, action)) return { ok: false, reason: '操作不存在' };
    if (!keyBindingCodeAllowed(code)) return { ok: false, reason: '该按键不可绑定' };
    const conflict = this.actionForCode(code);
    if (conflict && conflict !== action) return { ok: false, reason: '此键已分配给「' + this.label(conflict) + '」' };
    this._bindings[action] = code; this._save();
    return { ok: true, action, code, display: keyBindingDisplay(code) };
  }
  reset() { this._bindings = Object.assign({}, KEY_BINDING_DEFAULTS); this._save(); return this.list(); }
  beginCapture(action) { if (!Object.prototype.hasOwnProperty.call(KEY_BINDING_DEFAULTS, action)) return false; this._capture = action; return true; }
  captureAction() { return this._capture; }
  finishCapture() { this._capture = null; }
  isCapturing() { return this._capture != null; }
}
HOST.makeKeyBindings = opts => new KeyBindingsModel(opts);
