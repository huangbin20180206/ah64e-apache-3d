// ============================================================
// 70-radio.js — 无线电中文喊话（2026-10-19 体验批 E2）
// ============================================================
// 公开 Preview 仅显示底部无线电字幕，不加载或播放语音文件。只在游戏模式任务局里触发。
// 两个角色：指挥所（开局/完成/失败/误伤）、射手（击毁/连杀/中弹/锁定/击落）。
// 优先级：高优先级打断低优先级；同级或更低在说话时丢弃（不排队，免得滞后）。
// 击毁类台词至少间隔 5s，中弹至少 8s，避免话痨。轮换不用随机数（按计数）。
// 旋翼、武器与警报仍由独立音效模块控制；旧 ah64_radio 偏好不影响字幕。
// ============================================================

const RADIO_LINES = {
  start: { who: '指挥所', p: 2, ids: ['start1', 'start2'],
    txt: ['毒蛇一号，这里是指挥所。你已进入作战区域，清除所有目标。', '毒蛇一号，目标区域确认，自由开火。'] },
  done: { who: '指挥所', p: 3, ids: ['done1', 'done2'],
    txt: ['干得漂亮，毒蛇一号！所有目标已清除，可以返航。', '指挥所收到，战区已肃清。毒蛇一号，返航吧。'] },
  // v9（Kyle 2026-12-27 定）：无尽模式清完一波不再说"可以返航"，改用专用播报
  wave: { who: '指挥所', p: 3, ids: ['wave1', 'wave2'],
    txt: ['毒蛇一号，本波已肃清。下一波敌军正在集结，保持警戒。', '指挥所收到，这一波打干净了。准备迎接下一波，别松劲。'] },
  fail: { who: '指挥所', p: 3, ids: ['fail1'], txt: ['毒蛇一号，任务失败，立即撤出战区。'] },
  civ: { who: '指挥所', p: 3, ids: ['civ1', 'civ2'], txt: ['停火！停火！你打到平民了！', '注意识别目标，那是平民！'] },
  kill: { who: '射手', p: 1, cd: 5, ids: ['kill1', 'kill2', 'kill3', 'kill4'],
    txt: ['目标摧毁！', '命中，目标起火。', '打中了，又干掉一个。', '装甲目标已摧毁。'] },
  multi: { who: '射手', p: 1, cd: 4, ids: ['multi1', 'multi2'], txt: ['连续击毁，漂亮！', '一串全干掉了！'] },
  inf: { who: '射手', p: 1, ids: ['inf1'], txt: ['地面步兵已肃清。'] },
  air: { who: '射手', p: 2, ids: ['air1'], txt: ['敌机击落！'] },
  hit: { who: '射手', p: 2, cd: 8, ids: ['hit1', 'hit2'], txt: ['我们中弹了！', '机身受损，注意规避！'] },
  lock: { who: '射手', p: 3, cd: 10, ids: ['lock1'], txt: ['被雷达锁定了！看 RWR 类型，投放箔条或热焰弹并规避！'] },
};

const RADIO = { curP: 0, until: 0, rr: {}, last: {}, el: null, hideT: 0, samPh: 'idle' };
HOST.radio = RADIO;

function _radioSub(who, txt) {
  if (!RADIO.el) {
    const st = document.createElement('style');
    st.textContent =
      '#radio-sub{position:fixed;left:50%;bottom:15vh;transform:translateX(-50%);z-index:31;pointer-events:none;' +
      'max-width:min(80vw,640px);padding:7px 14px;border-radius:6px;background:rgba(10,14,10,.62);' +
      'border-left:3px solid #9fd36a;color:#e8f2dc;font:14px/1.45 sans-serif;opacity:0;transition:opacity .2s}' +
      '#radio-sub.on{opacity:1}#radio-sub b{color:#9fd36a;font-weight:600;margin-right:.5em}';
    document.head.appendChild(st);
    const el = document.createElement('div');
    el.id = 'radio-sub';
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    RADIO.el = el;
  }
  RADIO.el.innerHTML = '<b>◉ ' + who + '</b>' + txt;
  RADIO.el.classList.add('on');
}

// 触发一句台词；返回是否显示
function radioSay(kind) {
  const L = RADIO_LINES[kind];
  if (!L || appState.mode !== 'play' || !S._mission) return false;
  const now = performance.now() / 1000;
  if (L.cd && now - (RADIO.last[kind] || -1e9) < L.cd) return false;
  if (now < RADIO.until && L.p <= RADIO.curP) return false;
  RADIO.last[kind] = now;
  const i = (RADIO.rr[kind] = ((RADIO.rr[kind] || 0) + 1)) % L.ids.length;
  const dur = 1.2 + L.txt[i].length * 0.17;
  RADIO.curP = L.p; RADIO.until = now + dur;
  RADIO.hideT = dur + 0.6;
  _radioSub(L.who, L.txt[i]);
  if (HOST.audio && HOST.audio.playSfx) HOST.audio.playSfx('squelch');
  return true;
}

// 每帧（真实时钟）：字幕淡出、SAM 锁定沿检测
function radioTick(rawDt) {
  if (RADIO.hideT > 0) {
    RADIO.hideT -= rawDt;
    if (RADIO.hideT <= 0 && RADIO.el) RADIO.el.classList.remove('on');
  }
  if (appState.mode !== 'play' && RADIO.el && RADIO.el.classList.contains('on')) {
    RADIO.el.classList.remove('on'); RADIO.hideT = 0;
  }
  const ph = samwar ? samwar.phase : 'idle';
  if (ph === 'lock' && RADIO.samPh !== 'lock' && S._mission && S._mission.phase === 'active') radioSay('lock');
  RADIO.samPh = ph;
}
