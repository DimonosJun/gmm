'use strict';

/* companies.js (v37): главный экран на companies.html.
   Заставка с прогрессом живёт здесь и показывается только при свежем
   входе в приложение. Решают document.referrer и тип навигации —
   никаких флагов в хранилищах:
   - пришёл с company.html / event.html — прогресс не нужен;
   - возврат «назад» (навигация back_forward) — тоже нет;
   - ?force=1 (кнопка обновления) — показываем прогресс до прихода данных;
   - иначе это свежий запуск — показываем заставку и грузим данные по сети.
   Вся стартовая логика обёрнута в try/catch: любая ошибка старта видна
   на странице, а не только в консоли. */
console.log('dolzhok: companies v37 — прогресс + диагностика старта');
let ready = false;
let splashPending = false;
const state = { companies: [] };

function showMain() {
  const b = $('boot');
  if (b) b.style.display = 'none';
  const m = $('main');
  if (m) m.style.display = '';
}
function unblock() {
  if (ready) return;
  if (splashPending) return; /* заставка сама откроет экран в свой момент */
  ready = true;
  showMain();
}
function showListError(e) {
  const box = $('company-list');
  if (box) box.innerHTML = '<div class="empty">Не удалось отрисовать список: ' + esc(e && e.message ? e.message : e) + '</div>';
}
function safeRender() {
  try { renderCompanies(); } catch (e) { showListError(e); }
}

function renderCompanies() {
  const box = $('company-list');
  if (!box) return;
  try {
  if (!state.companies.length) {
    box.innerHTML = '<div class="empty">Пока вы ни в одной компании.<br>Создайте свою — или попросите близких добавить вас в их.</div>';
  } else {
    box.innerHTML = state.companies.map(c =>
      '<div class="row">' +
        '<a class="row-title av-wrap" href="./company.html?id=' + encodeURIComponent(c.id) + '">' +
          avatarHtml(avFor('company', c.id), c.name, 'md') +
          '<span>' + esc(c.name) + '</span>' +
        '</a>' +
        (c.owner ? '<span class="muted">' + esc(c.owner) + '</span>' : '') +
      '</div>'
    ).join('');
  }
  ensureCreateCard();
  } catch (e) { showListError(e); }
}

/* карточка создания компании: если в HTML есть готовая форма — используем её,
   если нет — рисуем сами. Поле «ваше имя» в ВК не нужно: создателя вписывает профиль. */
function ensureCreateCard() {
  let card = $('create-card');
  if (!card) {
    const btn = $('create-company');
    if (btn && btn.closest) card = btn.closest('.card');
  }
  if (!card) {
    const main = document.querySelector('main') || document.body;
    card = document.createElement('div');
    card.className = 'card';
    card.id = 'create-card';
    main.appendChild(card);
    card.innerHTML =
      '<h3>Новая компания</h3>' +
      '<div class="inline">' +
        '<input id="new-company" placeholder="Название, например «Дача»">' +
        '<button id="create-company">Создать</button>' +
      '</div>';
  }
  const oi = $('new-owner');
  if (oi) {
    oi.style.display = 'none';
    const prev = oi.previousElementSibling;
    if (prev && prev.tagName === 'LABEL') prev.style.display = 'none';
  }
  const btn = $('create-company');
  if (btn && !btn.dataset.wired) {
    btn.dataset.wired = '1';
    btn.addEventListener('click', createCompany);
  }
}

async function createCompany() {
  const nameEl = $('new-company');
  const name = (nameEl ? nameEl.value : '').trim();
  if (!name) { setMsg('Введите название компании', true); return; }
  /* свежая сессия: профиль мог ещё не успеть прийти из ВК — дождёмся,
     чтобы записать настоящее имя, а не «Владелец» */
  if (!window.VK_USER_NAME && window.whenProfileReady) {
    try { await window.whenProfileReady; } catch (e) {}
  }
  setLoading(true);
  try {
    const d = await api('createCompany', {
      name: name,
      owner: window.VK_USER_NAME || 'Владелец',
      vkName: window.VK_USER_NAME || '',
      vkPhoto: window.VK_USER_PHOTO || ''
    });
    setMsg('');
    if (d && d.companies) {
      state.companies = d.companies;
      Cache.store.set('companies', state.companies);
    }
    if (d && d.id) {
      location.href = './company.html?id=' + encodeURIComponent(d.id);
      return;
    }
  } catch (e) {
    setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    unblock();
    safeRender();
  }
}

/* --- Решение о показе заставки: по referrer и типу навигации --- */
function decideSplash() {
  let ref = '';
  try { ref = String(document.referrer || ''); } catch (e) {}
  let navType = 'navigate';
  try {
    const nav = (window.performance && performance.getEntriesByType) ? performance.getEntriesByType('navigation') : null;
    if (nav && nav[0] && nav[0].type) navType = nav[0].type;
  } catch (e) {}
  /* index.html в списке источников больше нет: он теперь мгновенный
     редирект, и после него прогресс как раз нужен */
  const fromScreens = /company\.html|event\.html/i.test(ref);
  let force = false;
  try { force = /[?&]force=1/.test(location.search); } catch (e) {}
  /* прогресс — при обновлении (↻) и при свежем запуске;
     возврат из компании/встречи, «назад» и перезагрузка — без него */
  return force || (!fromScreens && navType !== 'back_forward' && navType !== 'reload');
}

/* --- Заставка: анимация 0 → 90%, на приходе данных — рывок до 100% и открытие --- */
/* Прогресс: если разметки загрузки на странице нет — создаём сами,
   со своими стилями, чтобы не зависеть от style.css */
function ensureSplash() {
  let boot = $('boot');
  if (!boot) {
    boot = document.createElement('div');
    boot.id = 'boot';
    if (document.body.firstChild) document.body.insertBefore(boot, document.body.firstChild);
    else document.body.appendChild(boot);
  }
  boot.innerHTML =
    '<div class="boot-title">Должок! ☝️</div>' +
    '<div class="boot-barwrap"><div id="boot-bar"></div></div>' +
    '<div id="boot-pct">0%</div>';
  try {
    if (!document.getElementById('boot-inline-style')) {
      const st = document.createElement('style');
      st.id = 'boot-inline-style';
      st.textContent = [
        '#boot{position:fixed;top:0;left:0;right:0;bottom:0;z-index:999;background:#f4f7f0;',
        'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;}',
        '#boot .boot-title{font-size:26px;font-weight:700;color:#2c3a2f;}',
        '#boot .boot-barwrap{width:min(260px,70vw);height:10px;border-radius:6px;background:#dfe8d8;overflow:hidden;}',
        '#boot #boot-bar{width:0%;height:100%;border-radius:6px;background:linear-gradient(90deg,#5a9e6f,#7a9a6d);transition:width .2s linear;}',
        '#boot #boot-pct{font-size:14px;color:#7a8a7c;}'
      ].join('');
      document.head.appendChild(st);
    }
    boot.style.display = 'flex';
  } catch (e) {}
  return boot;
}

function startSplashFlow() {
  splashPending = true;
  ensureSplash();
  const bar = $('boot-bar');
  const pct = $('boot-pct');
  let val = 0;
  let arrived = false;
  let finished = false;
  function draw() {
    try {
      if (bar) bar.style.width = Math.round(val) + '%';
      if (pct) pct.textContent = Math.round(val) + '%';
    } catch (e) {}
  }
  draw();
  const iv = setInterval(function () {
    if (finished) { clearInterval(iv); return; }
    if (arrived) {
      val = Math.min(100, val + 8);
      draw();
      if (val >= 100) {
        finished = true;
        clearInterval(iv);
        setTimeout(function () {
          splashPending = false;
          ready = true;
          showMain();
        }, 250);
      }
    } else {
      val += (90 - val) * 0.08;
      draw();
    }
  }, 50);
  window.__splashData = function () { arrived = true; };
  /* жёсткий предел: даже если сеть молчит — через 8 секунд показываем экран */
  setTimeout(function () { arrived = true; }, 8000);
}

/* в режиме заставки грузим сразу из сети (это и есть «загрузка данных»),
   в обычном режиме — кэш мгновенно, сеть тихо обновляет (stale-while-revalidate) */
async function loadCompanies() {
  const force = !!(window.isForceRefresh && window.isForceRefresh()) || !!window.__splashMode;
  let cached = null;
  try {
    if (window.Cache && Cache.store && Cache.store.peek) cached = Cache.store.peek('companies');
    else if (window.cacheGet) { const w = cacheGet('companies'); cached = w && w.v ? w.v : null; }
  } catch (e) { cached = null; }
  if (cached && cached.length && !force) {
    state.companies = cached;
    safeRender();
    setLoading(false);
    unblock();
  }
  setLoading(true);
  try {
    const d = await api('getCompanies');
    state.companies = d.companies || [];
    try { Cache.store.set('companies', state.companies); } catch (e) {}
    setMsg('');
  } catch (e) {
    if (cached && cached.length) setMsg('Нет связи — показаны сохранённые данные');
    else setMsg('Ошибка: ' + (e && e.message ? e.message : e), true);
  } finally {
    setLoading(false);
    try { if (window.__splashData) window.__splashData(); } catch (e) {}
    unblock();
    safeRender();
  }
  /* снятие ?force=1 с адреса, чтобы перезагрузка страницы не считалась обновлением */
  try {
    if (/[?&]force=1/.test(location.search)) {
      const u = new URL(location.href);
      u.searchParams.delete('force');
      history.replaceState(null, '', u.pathname + (u.search || ''));
    }
  } catch (e) {}
}

(async function () {
  try {
    let splash = false;
    try { splash = decideSplash(); } catch (e) { splash = false; }
    window.__splashMode = splash;
    const main = $('main');
    const boot = $('boot');
    try {
      if (main) main.style.display = splash ? 'none' : '';
      if (boot && !splash) boot.style.display = 'none';
    } catch (e) {}
    /* предохранитель: как бы ни пошло дальше — экран откроется */
    setTimeout(function () {
      splashPending = false;
      unblock();
    }, 9000);
    if (splash) startSplashFlow();
    try {
      await initPage();
    } catch (e) {
      console.log('dolzhok: старт — ошибка init:', (e && e.message) || e);
    }
    loadCompanies();
    try { loadAvatars('').then(function () { safeRender(); }); } catch (e) {}
  } catch (fatal) {
    /* ошибка старта видна на странице, а не только в консоли */
    splashPending = false;
    ready = true;
    showMain();
    try {
      const b = $('boot');
      if (b) b.style.display = 'none';
    } catch (e) {}
    try { setMsg('Ошибка запуска: ' + ((fatal && fatal.message) || fatal), true); } catch (e) {}
    try { safeRender(); } catch (e) {}
  }
})();
window.avatarsChanged = function () { renderCompanies(); };
