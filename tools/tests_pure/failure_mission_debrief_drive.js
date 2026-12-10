'use strict';
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('src/app/70-mission.js', 'utf8');
const config = JSON.parse(process.argv[2]);
function functionSource(name) {
  const start = source.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('missing production function: ' + name);
  const end = source.indexOf('\n}', start);
  if (end < 0) throw new Error('unterminated production function: ' + name);
  return source.slice(start, end + 2);
}

// 直接执行生产失败入口，验证原因文案与失败结算调用次数。
if (config.failPath) {
  const counts = { failed: 0, review: 0, present: 0 };
  const elements = new Map();
  const ui = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', innerHTML: '', style: {},
      classList: { add() {}, remove() {} } });
    return elements.get(id);
  };
  const m = { variant: config.variant || 'standard', t0: 0, frozen: false };
  let options;
  const context = { S: { _mission: m, time: 20 }, UI: ui,
    document: { getElementById: () => ({}) }, HOST: {}, targets: { totalCount: 10, aliveCount: 3, _heliDmg: 0 },
    stopSortieCruise() {}, radioSay() {}, fmtMissionTime: String, missionTimeout: () => 360,
    missionVariant: () => ({ name: '测试任务' }), _deathAnalysisHtml: () => '',
    betty: null, music: null, arcade: { onMissionFailed: () => counts.failed++ }, _missionLevel: () => null,
    _appendFailureDebrief: () => counts.review++, _presentMissionResult: (_, value) => { counts.present++; options = value; },
  };
  vm.runInNewContext(functionSource('failMission') + '\nthis.fail = failMission;', context);
  context.fail(config.reason);
  context.fail(config.reason);
  process.stdout.write(JSON.stringify({ reasonText: options.reason, html: ui('mission-body').innerHTML, counts }));
  process.exit(0);
}

class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null;
    this.attributes = {}; this._className = ''; this.textContent = ''; this.scrollTop = 0;
    this.classList = {
      contains: name => this._className.split(/\s+/).includes(name),
      add: name => { if (!this.classList.contains(name)) this._className = (this._className + ' ' + name).trim(); },
      remove: name => { this._className = this._className.split(/\s+/).filter(item => item && item !== name).join(' '); },
    };
  }
  set className(value) { this._className = String(value); }
  get className() { return this._className; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  appendChild(child) {
    if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(item => item !== child);
    child.parentNode = this; this.children.push(child); return child;
  }
  replaceChildren(...children) {
    for (const child of this.children) child.parentNode = null;
    this.children = []; for (const child of children) this.appendChild(child);
  }
  querySelector(selector) {
    const className = selector.startsWith('.') ? selector.slice(1) : '';
    const visit = root => {
      for (const child of root.children) {
        if (className && child.classList.contains(className)) return child;
        const nested = visit(child); if (nested) return nested;
      }
      return null;
    };
    return visit(this);
  }
}

const body = new Element('div'), panel = new Element('section');
const ui = { 'mission-body': body, mission: panel };
const document = { createElement: tag => new Element(tag), getElementById: () => null, head: { appendChild() {} } };
const m = { phase: 'failed', failedReason: config.reason, variant: config.variant || 'standard',
  _airKills: config.airKills, shotsBy: config.shotsBy, hitsBy: config.hitsBy, hitsTaken: config.hitsTaken, _dmgLog: config.damageLog };
const targets = config.targets === null ? null : { totalCount: config.targets.total, aliveCount: config.targets.alive, _heliDmg: config.damage };
const rig = { gunAmmo: 9, rocketAmmo: 4, hfAmmo: 2, gun0: 10, rk0: 4, hf0: 2 };
const resources = config.fuel === null ? null : { state: () => ({ fuel: config.fuel }) };
const arcade = config.killsBy === null ? null : { stats: () => ({ killsBy: config.killsBy }) };
const context = {
  document, UI: id => ui[id] || null, HOST: { readingHint: { stop() {}, sync() {} } }, AIRSUP_KILLS: 6,
  fmtMissionTime: value => String(value), targets, rig, resources, arcade,
  missionAmmoUsed: null, _KILL_NAMES: { tank: '坦克', truck: '卡车', sam: '防空导弹车' },
};
const snippets = [functionSource('missionAmmoUsed'), functionSource('_missionTelemetryNumber'), functionSource('_failureMissionAdvice'),
  functionSource('_appendFailureDebrief'), functionSource('_presentMissionResult')];
vm.runInNewContext(snippets.join('\n') + '\nthis.api = { missionAmmoUsed, advice: _failureMissionAdvice, append: _appendFailureDebrief, present: _presentMissionResult };', context);
const api = context.api;
context.missionAmmoUsed = api.missionAmmoUsed;
api.append(m, config.reason);
const death = new Element('div'); death.className = 'p5-death'; death.textContent = '受击来源：防空火力'; body.appendChild(death);
const retry = new Element('div'); retry.className = 'mhint'; retry.textContent = '按 B 或点重试'; body.appendChild(retry);
api.present(m, { elapsed: 42, reason: '任务失败原因' });
function flatten(node) { return [node, ...node.children.flatMap(flatten)]; }
const nodes = flatten(body);
const summary = nodes.find(node => node.classList.contains('mission-summary'));
const review = nodes.find(node => node.classList.contains('mission-failure-review'));
const report = nodes.find(node => node.classList.contains('mission-report'));
function sumKnownCounts(counts) {
  if (!counts || ![1, 2, 3].every(id => Object.prototype.hasOwnProperty.call(counts, id)
    && Number.isFinite(Number(counts[id])) && Number(counts[id]) >= 0)) return null;
  return [1, 2, 3].reduce((sum, id) => sum + Number(counts[id]), 0);
}
const adviceNode = review && review.querySelector('.mission-failure-review-advice');
process.stdout.write(JSON.stringify({
  advice: adviceNode ? adviceNode.textContent : '', reviewVisible: !!(summary && review && review.parentNode === summary),
  summaryText: summary ? flatten(summary).map(node => node.textContent).join(' ') : '',
  reviewText: review ? flatten(review).map(node => node.textContent).join(' ') : '',
  reportPreservesDeath: !!(report && flatten(report).some(node => node.classList.contains('p5-death'))),
  reportPreservesRetry: !!(report && flatten(report).some(node => node.textContent === '按 B 或点重试')),
  shots: api.missionAmmoUsed(m),
}));
