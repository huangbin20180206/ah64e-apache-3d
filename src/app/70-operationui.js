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
  function campaignIntelBlock(level, intel) {
    if (!level || (level.id !== '3-2' && level.id !== '5-5') || intel === undefined) return null;
    const confirmed = !!(intel && intel.version === 1 && intel.radarSuppressed === true);
    const panel = node('section', 'campaign-intel');
    panel.dataset.status = confirmed ? 'confirmed' : 'unknown';
    panel.setAttribute('aria-label', '战役接续情报');
    panel.appendChild(node('div', 'campaign-intel-title', confirmed ? '已确认情报' : '未知情报'));
    if (level.id === '5-5') {
      panel.appendChild(node('p', 'campaign-intel-copy', confirmed
        ? '已确认：5-4 高原雷达站与防空发射车均已摧毁；山口低空入口已打开，但雷暴纵队威胁仍在。'
        : '情报未知：战役档没有 5-4 的已确认压制结果；进入山口时按高原防空网仍活动处理。'));
    } else {
      panel.appendChild(node('p', 'campaign-intel-copy', confirmed
        ? '已确认：3-1 雷达站与防空发射车均已摧毁；这不代表河谷威胁已全部解除。'
        : '情报未知：战役档没有 3-1 的已确认压制结果；规划时按雷达与防空车仍可能活动处理。'));
    }
    return panel;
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
  function capturePreparationState() {
    const body = UI('mission-body'), panel = UI('mission');
    const box = body && body.querySelector('.mission-preparation'), active = document.activeElement;
    return { bodyScroll: body ? body.scrollTop : 0, panelScroll: panel ? panel.scrollTop : 0,
      focus: box && box.contains(active) ? { name: active.name, value: active.value } : null };
  }
  function restorePreparationState(state) {
    if (!state) return;
    const body = UI('mission-body'), panel = UI('mission');
    const box = body && body.querySelector('.mission-preparation');
    if (box && state.focus) {
      const input = [...box.querySelectorAll('input')].find(input => input.name === state.focus.name
        && input.value === state.focus.value && !input.disabled);
      (input || box).focus({ preventScroll: true });
    }
    if (body) body.scrollTop = state.bodyScroll;
    if (panel) panel.scrollTop = state.panelScroll;
  }
  function removePreparation() {
    const body = UI('mission-body'), panel = UI('mission');
    if (body) for (const old of body.querySelectorAll('.mission-preparation')) old.remove();
    if (panel) panel.classList.remove('has-preparation');
  }
  function syncPreparationLock(locked) {
    const body = UI('mission-body'), box = body && body.querySelector('.mission-preparation');
    if (!box || box.dataset.locked === String(!!locked)) return;
    box.dataset.locked = String(!!locked);
    for (const input of box.querySelectorAll('input')) input.disabled = !!locked;
    const status = box.querySelector('.preparation-status');
    if (status) status.textContent = locked ? '方案已锁定' : '地面准备 · 选择立即生效';
  }
  function preparationCard(level, preparation, locked, onSelect, effectiveAmmo) {
    const box = node('section', 'mission-preparation');
    box.dataset.preparation = 'true'; box.tabIndex = -1;
    box.setAttribute('aria-label', '任务准备');
    const head = node('div', 'preparation-head');
    head.append(node('h3', '', '任务准备'), node('span', 'preparation-status', locked ? '方案已锁定' : '地面准备 · 选择立即生效'));
    box.appendChild(head);
    // 保留 radio 的方向键、空格和触摸默认行为，只隔离游戏层输入。
    for (const event of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick',
      'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown', 'keyup', 'keypress']) {
      box.addEventListener(event, e => e.stopPropagation());
    }
    const groups = node('div', 'preparation-groups');
    for (const [key, title, options] of [
      ['routeId', '出击路线', [['direct', '直达'], ['flank', '侧向经由']]],
      ['loadoutId', '武器挂载', [['hellfire', '地狱火'], ['unguided', '无地狱火 · 补偿火箭']]],
    ]) {
      const group = node('fieldset', 'preparation-group');
      group.appendChild(node('legend', '', title));
      for (const [id, label] of options) {
        const wrap = node('label', 'preparation-option'), input = node('input');
        input.type = 'radio'; input.name = key === 'routeId' ? 'mission-prep-route' : 'mission-prep-loadout';
        input.value = id; input.checked = preparation[key] === id; input.disabled = !!locked;
        input.addEventListener('change', () => {
          if (!input.checked || input.disabled) return;
          const accepted = onSelect(key === 'routeId' ? id : preparation.routeId, key === 'loadoutId' ? id : preparation.loadoutId);
          if (accepted === false) for (const option of box.querySelectorAll('input')) {
            option.checked = option.value === preparation[option.name === 'mission-prep-route' ? 'routeId' : 'loadoutId'];
          }
        });
        wrap.append(input, node('span', '', label)); group.appendChild(wrap);
      }
      groups.appendChild(group);
    }
    box.appendChild(groups);
    const ammo = effectiveAmmo || preparation.ammo;
    if (ammo) box.appendChild(node('p', 'preparation-ammo', '实际载荷 · 机炮 ' + ammo.gun + ' · 火箭 ' + ammo.rocket + ' · 地狱火 ' + ammo.hellfire));
    box.appendChild(node('p', 'preparation-tradeoff', '侧向经由：航程更长，不保证规避防空；直达沿原航线出击。'));
    const advice = preparation.loadoutId === 'unguided'
      ? '火力建议：优先用补偿火箭处理坦克，机炮留给卡车与轻目标；先锁定再开火。'
      : '火力建议：地狱火优先处理坦克，火箭用于集群或软目标，机炮用于补刀。';
    box.appendChild(node('p', 'preparation-advice', advice));
    if (preparation.loadoutId === 'unguided') {
      const tanks = level && level.id === '3-1' ? 3
        : (level && level.layout && Array.isArray(level.layout.units)
          ? level.layout.units.filter(unit => unit && unit.type === 'tank').length : 2);
      const rule = tanks + ' 辆坦克 × 2 枚 = +' + (tanks * 2);
      box.appendChild(node('p', 'preparation-tradeoff', '无地狱火：' + rule
        + ' 枚补偿火箭（基础方案），不代表等价战力。'));
    }
    box.appendChild(node('p', 'preparation-foot', '沿用当前选择起飞；起飞开始后锁定。'));
    box.dataset.locked = String(!!locked);
    return box;
  }
  function briefing(level, deployment, preparation, locked, onSelect = () => false, effectiveAmmo, campaignIntel) {
    bindNavigation();
    const body = UI('mission-body');
    if (!body) return;
    const state = capturePreparationState();
    removePreparation();
    for (const old of body.querySelectorAll('.operation-story,.mintro')) old.remove();
    if (preparation) {
      body.prepend(preparationCard(level, preparation, locked, onSelect, effectiveAmmo));
      const panel = UI('mission'); if (panel) panel.classList.add('has-preparation');
    }
    const story = block(level, 'briefing');
    if (story) {
      const intel = campaignIntelBlock(level, campaignIntel);
      if (intel) story.appendChild(intel);
      if (deployment && !deployment.training) {
        story.appendChild(node('div', 'operation-route', '友军后方 → 集结 → 接敌 → 目标 → 归队'));
      }
      body.prepend(story);
    }
    const place = document.querySelector('#sortie-nav .sortie-location');
    if (place) place.textContent = level && level.story ? level.story.location : '';
    restorePreparationState(state);
  }
  function result(level, options) {
    const body = UI('mission-body');
    if (!body) return;
    removePreparation();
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
    removePreparation();
    const body = UI('mission-body');
    if (body) for (const old of body.querySelectorAll('.operation-story')) old.remove();
  }
  function map(box, levels, records) {
    if (!box) return;
    const heading = box.querySelector('.lm-t');
    if (heading) heading.textContent = '晨星走廊';
    const lead = node('p', 'lm-operation-lead', '恢复南部机场至北部山口的补给与撤离通道。沿行动路线推进，每次出击从友军后方开始。');
    const workspace = box.querySelector('.lm-workspace') || box.querySelector('.lm-cols');
    if (workspace) workspace.before(lead);
    for (const card of box.querySelectorAll('.lm-lv')) {
      const level = levels.byId(card.dataset.level);
      if (!level || !level.story) continue;
      card.appendChild(node('span', 'lv-location', level.story.location + ' · ' + level.story.time));
    }
  }
  function preview(box, level, record, campaignIntel) {
    const story = block(level, 'preview');
    if (!story) return;
    story.querySelector('.operation-place').classList.add('lm-preview-place');
    const intel = campaignIntelBlock(level, campaignIntel);
    if (intel) story.appendChild(intel);
    // 行动后果只有真实通关后可阅读，预览不会提前揭露后续剧情。
    if (record && record.clears > 0) {
      story.appendChild(node('p', 'operation-outcome', '已达成 · ' + level.story.outcome));
      story.appendChild(node('p', 'operation-handoff', '接续 · ' + level.story.handoff));
    }
    box.appendChild(story);
  }
  return { briefing, result, clear, bindNavigation, map, preview, capturePreparationState, restorePreparationState, syncPreparationLock };
})();
HOST.operationUI = operationUI;
