// 晨星走廊展示层：只读取关卡和出动数据，操作经 HOST.sortie 发出。
const operationUI = (() => {
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = String(text);
    return el;
  };
  function block(level, kind) {
    if (!level || !level.story) return null;
    const story = level.story;
    const wrap = node('section', 'operation-story operation-' + kind);
    wrap.setAttribute('aria-label', kind === 'result' ? '行动后果与接续' : '行动背景');
    wrap.appendChild(node('div', 'operation-kicker', story.operation + ' / ' + level.id));
    wrap.appendChild(node('div', 'operation-place', story.location + ' · ' + story.time));
    if (kind === 'result') {
      wrap.appendChild(node('p', 'operation-outcome', story.outcome));
      wrap.appendChild(node('p', 'operation-handoff', '接续 · ' + story.handoff));
    } else {
      wrap.appendChild(node('p', 'operation-situation', story.situation));
    }
    return wrap;
  }
  function bindNavigation() {
    const nav = UI('sortie-nav');
    const button = UI('sortie-cruise');
    if (!nav || !button || nav.dataset.bound) return;
    nav.dataset.bound = 'true';
    // 阻止画布的指针/键盘处理收到这次操作，避免点巡航同时开火。
    for (const event of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'keydown', 'keyup']) {
      nav.addEventListener(event, e => e.stopPropagation());
    }
    button.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      if (!button.disabled && HOST.sortie && HOST.sortie.toggle) HOST.sortie.toggle();
    });
    const back = UI('sortie-return');
    if (back) back.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      if (!back.disabled && HOST.sortie && HOST.sortie.returnHome) HOST.sortie.returnHome();
    });
    const sync = () => document.body.classList.toggle('sortie-visible', !nav.hidden);
    if (typeof MutationObserver !== 'undefined') new MutationObserver(sync).observe(nav, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }
  function briefing(level, deployment) {
    bindNavigation();
    const body = UI('mission-body');
    if (!body) return;
    for (const old of body.querySelectorAll('.operation-story,.mintro')) old.remove();
    const story = block(level, 'briefing');
    if (story) {
      if (deployment && !deployment.training) {
        story.appendChild(node('div', 'operation-route', '友军后方 → 集结 → 接敌 → 目标 → 归队'));
      }
      body.prepend(story);
    }
    const place = document.querySelector('#sortie-nav .sortie-location');
    if (place) place.textContent = level && level.story ? level.story.location : '';
  }
  function result(level, options) {
    const body = UI('mission-body');
    if (!body) return;
    for (const old of body.querySelectorAll('.operation-story')) old.remove();
    clearNavigation();
    if (options && options.failed) return;
    const story = block(level, 'result');
    if (story) body.prepend(story);
  }
  function clearNavigation() {
    const nav = UI('sortie-nav');
    if (nav) nav.hidden = true;
    document.body.classList.remove('sortie-visible');
  }
  function clear() {
    clearNavigation();
    const body = UI('mission-body');
    if (body) for (const old of body.querySelectorAll('.operation-story')) old.remove();
  }
  function map(box, levels, records) {
    if (!box) return;
    const heading = box.querySelector('.lm-t');
    if (heading) heading.textContent = '晨星走廊';
    const lead = node('p', 'lm-operation-lead', '恢复南部机场至北部山口的补给与撤离通道。沿行动路线推进，每次出击从友军后方开始。');
    const cols = box.querySelector('.lm-cols');
    if (cols) cols.before(lead);
    for (const card of box.querySelectorAll('.lm-lv')) {
      const level = levels.byId(card.dataset.level);
      if (!level || !level.story) continue;
      card.appendChild(node('span', 'lv-location', level.story.location + ' · ' + level.story.time));
      const details = node('details', 'lm-story-detail');
      const summary = node('summary', '', level.id + ' 行动档案');
      details.appendChild(summary);
      details.appendChild(node('p', '', level.story.situation));
      const record = records.rec(level.id);
      if (record && record.clears > 0) {
        details.appendChild(node('p', 'operation-outcome', '已达成 · ' + level.story.outcome));
        details.appendChild(node('p', 'operation-handoff', '接续 · ' + level.story.handoff));
      }
      // 档案只是阅读入口，出击仍经过原按钮与存档门禁。
      card.after(details);
    }
  }
  return { briefing, result, clear, bindNavigation, map };
})();
HOST.operationUI = operationUI;
