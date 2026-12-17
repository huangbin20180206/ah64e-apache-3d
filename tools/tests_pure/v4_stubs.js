// v4_stubs.js — v4 体验批（70-hitdir / 70-replay）node 仿真共用桩：极简 DOM / THREE / 宿主
'use strict';
function mkEl(id) {
  const cls = new Set();
  const props = {};
  const el = {
    id, children: [], textContent: '', innerHTML: '', offsetWidth: 1, tabIndex: -1, type: '', className: '',
    style: { setProperty(k, v) { props[k] = v; }, getPropertyValue(k) { return props[k]; }, opacity: '', transform: '', cssText: '' },
    classList: {
      add(...c) { c.forEach(x => cls.add(x)); }, remove(...c) { c.forEach(x => cls.delete(x)); },
      toggle(c, on) { if (on === undefined) on = !cls.has(c); if (on) cls.add(c); else cls.delete(c); return on; },
      contains(c) { return cls.has(c); },
    },
    _ls: {},
    appendChild(c) { this.children.push(c); c.parent = this; return c; },
    addEventListener(n, f) { (this._ls[n] = this._ls[n] || []).push(f); },
    setAttribute() {}, click() { (this._ls.click || []).forEach(f => f({})); },
  };
  return el;
}
function mkDom() {
  const els = {};
  const document = {
    head: mkEl('head'), body: mkEl('body'),
    createElement: t => mkEl(''),
  };
  const UI = id => els[id] || null;
  const def = (...ids) => ids.forEach(i => { els[i] = mkEl(i); });
  return { document, UI, els, def };
}
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
}
const THREE = { Vector3 };
function mkCamera(fwd) {
  return {
    fov: 50, position: new Vector3(), _fwd: fwd || { x: 0, y: 0, z: 1 }, looks: 0, proj: 0,
    getWorldDirection(v) { return v.set(this._fwd.x, this._fwd.y, this._fwd.z); },
    lookAt() { this.looks++; }, updateProjectionMatrix() { this.proj++; },
  };
}
module.exports = { mkEl, mkDom, THREE, Vector3, mkCamera };
