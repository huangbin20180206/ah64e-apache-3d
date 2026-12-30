// ============================================================
// 96-keybindings.js — PC 键盘操作映射与本机持久化（纯逻辑）
// ============================================================
'use strict';
const KEY_BINDING_DEFAULTS = Object.freeze({
  rotor: 'Space', takeoff: 'KeyT', fpv: 'KeyC',
  forward: 'KeyW', backward: 'KeyS', turnLeft: 'KeyA', turnRight: 'KeyD',
  strafeLeft: 'KeyZ', strafeRight: 'KeyE', climb: 'KeyR', descend: 'KeyQ',
  gun: 'KeyG', rocket: 'KeyX', hellfire: 'KeyF', reload: 'KeyV',
  chaff: 'KeyJ', radarChaff: 'Semicolon', hoist: 'KeyK', nightVision: 'KeyO', flare: 'KeyY',
});
const KEY_BINDING_LABELS = Object.freeze({
  rotor: '启动 / 关停旋翼', takeoff: '起飞 / 降落', fpv: '第一人称驾驶',
  forward: '向前飞', backward: '向后飞', turnLeft: '左转', turnRight: '右转',
  strafeLeft: '左侧飞', strafeRight: '右侧飞', climb: '上升', descend: '下降',
  gun: '机炮（按住）', rocket: '火箭（按住）', hellfire: '发射地狱火',
  reload: '重新装填', chaff: '热焰弹（红外干扰）', radarChaff: '箔条（雷达干扰）',
  hoist: '绞车救援', nightVision: '切换夜视', flare: '发射照明弹',
});
const KEY_BINDING_FLIGHT_ACTIONS = Object.freeze(['forward', 'backward', 'turnLeft', 'turnRight', 'strafeLeft', 'strafeRight', 'climb', 'descend']);
const KEY_BINDING_STORAGE = 'ah64_keyboard_bindings_v1';
const KEY_BINDING_MIGRATION_FALLBACKS = Object.freeze(['Quote', 'Comma', 'Period', 'Slash', 'BracketRight', 'Backquote', 'BracketLeft', 'Backslash', 'Minus', 'Equal']);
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
  if (/^Numpad[0-9]$/.test(code)) return '小键盘 ' + code.slice(6);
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
    this._consumedCodes = new Set();
    this._load();
  }
  _load() {
    if (!this._storage) return;
    let rawStr = null;
    try {
      rawStr = this._storage.getItem(KEY_BINDING_STORAGE);
      const saved = JSON.parse(rawStr || 'null');
      if (!saved || saved.version !== 1 || !saved.bindings || typeof saved.bindings !== 'object') {
        // v8-g4：未来版本 / 结构不符的键位档在下次改键覆盖前原样备份（首份不覆盖）
        if (rawStr) this._backupUnreadable(rawStr);
        return;
      }
      const next = Object.assign({}, KEY_BINDING_DEFAULTS);
      const actions = Object.keys(KEY_BINDING_DEFAULTS);
      const savedValid = new Set();
      const used = new Set();
      // 先固定旧档中明确保存的动作，重复仍按旧规则视为损坏。
      for (const action of actions) {
        const code = saved.bindings[action];
        if (code == null || !keyBindingCodeAllowed(code)) continue;
        next[action] = code;
        if (used.has(code)) { this._backupUnreadable(rawStr); return; }
        used.add(code); savedValid.add(action);
      }
      // 再补缺失动作；WP1 的新动作若默认分号已被旧动作占用，改用备用键，
      // 保留旧动作不变，不能让整份旧档回退默认。
      for (const action of actions) {
        if (savedValid.has(action)) continue;
        if (used.has(next[action])) {
          if (action === 'radarChaff') {
            const fallback = KEY_BINDING_MIGRATION_FALLBACKS.find(code => !used.has(code));
            if (fallback) next[action] = fallback;
          }
          if (used.has(next[action])) { this._backupUnreadable(rawStr); return; }
        }
        used.add(next[action]);
      }
      this._bindings = next;
    } catch (e) { if (rawStr) this._backupUnreadable(rawStr); }
  }
  _backupUnreadable(rawStr) {
    try {
      if (typeof this._storage.setItem !== 'function') return;
      if (this._storage.getItem(KEY_BINDING_STORAGE + '_unreadable')) return;
      this._storage.setItem(KEY_BINDING_STORAGE + '_unreadable', String(rawStr));
    } catch (e) { /* 配额满/隐私模式：保持默认键位 */ }
  }
  _save() {
    this._lastSaveSucceeded = false;
    if (!this._storage) return false;
    try { this._storage.setItem(KEY_BINDING_STORAGE, JSON.stringify({ version: 1, bindings: this._bindings })); this._lastSaveSucceeded = true; return true; }
    catch (e) { return false; }
  }
  lastSaveSucceeded() { return this._lastSaveSucceeded === true; }
  get(action) { return this._bindings[action] || null; }
  isFlightAction(action) { return KEY_BINDING_FLIGHT_ACTIONS.includes(action); }
  actionForCode(code) { for (const action of Object.keys(this._bindings)) if (this._bindings[action] === code) return action; return null; }
  label(action) { return KEY_BINDING_LABELS[action] || action; }
  display(action) { return keyBindingDisplay(this.get(action) || ''); }
  formatHint(text) {
    const names = {};
    for (const action of Object.keys(KEY_BINDING_DEFAULTS)) names[keyBindingDisplay(KEY_BINDING_DEFAULTS[action])] = this.display(action);
    // 只匹配独立键名，单次替换避免交换键位后再次改写替换结果。
    return String(text == null ? '' : text).replace(/(^|[^A-Za-z0-9_])(空格|[A-Z])(?![A-Za-z0-9_])/g,
      (match, prefix, key) => prefix + (Object.prototype.hasOwnProperty.call(names, key) ? names[key] : key));
  }
  list() { return Object.keys(KEY_BINDING_DEFAULTS).map(action => ({ action, label: this.label(action), code: this.get(action), display: this.display(action) })); }
  isInterceptedCode(code) {
    for (const action of Object.keys(KEY_BINDING_DEFAULTS)) {
      if (KEY_BINDING_DEFAULTS[action] === code && this._bindings[action] !== code) return true;
      if (this._bindings[action] === code && KEY_BINDING_DEFAULTS[action] !== code) return true;
    }
    return false;
  }
  isReleasedFlightCode(code) {
    return KEY_BINDING_FLIGHT_ACTIONS.some(action => KEY_BINDING_DEFAULTS[action] === code && this._bindings[action] !== code);
  }
  bind(action, code) {
    if (!Object.prototype.hasOwnProperty.call(KEY_BINDING_DEFAULTS, action)) return { ok: false, reason: '操作不存在' };
    if (!keyBindingCodeAllowed(code)) return { ok: false, reason: '该按键不可绑定' };
    const conflict = this.actionForCode(code);
    if (conflict && conflict !== action) return { ok: false, reason: '此键已分配给「' + this.label(conflict) + '」' };
    this._bindings[action] = code;
    const persisted = this._save();
    return { ok: true, action, code, display: keyBindingDisplay(code), persisted };
  }
  reset() { this.finishCapture(); this._bindings = Object.assign({}, KEY_BINDING_DEFAULTS); this._save(); return this.list(); }
  beginCapture(action) { if (!Object.prototype.hasOwnProperty.call(KEY_BINDING_DEFAULTS, action)) return false; this._capture = action; return true; }
  captureAction() { return this._capture; }
  finishCapture() { this._capture = null; }
  isCapturing() { return this._capture != null; }
  consumeCode(code) { if (code) this._consumedCodes.add(code); }
  releaseCode(code) { this._consumedCodes.delete(code); }
  isConsumedCode(code) { return this._consumedCodes.has(code); }
}
HOST.makeKeyBindings = opts => new KeyBindingsModel(opts);
