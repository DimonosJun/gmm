/* companies.js (v32): cache-first — кэш на экран мгновенно, сеть обновляет в фоне.
   Стакан один раз за запуск (ui.js: hideBootIfSplashShown).
   Ключевое: unblock() не только прячет #boot, но и ПОКАЗЫВАЕТ #main —
   без этого после скрытия загрузочного экрана остаётся пустая страница.
   Плюс страховка: таймер снимает экран в любом случае. */
console.log('dolzhok: companies — cache-first активен');
let ready = false;
const state = { companies: [] };

function unblock() {
  if (ready) return;
  ready = true;
  const b = $('boot');
  if (b) b.style.display = 'none';
  const m = $('main');
  if (m) m.style.display = ''; /* показываем главный экран — это и был пропавший шаг */
  /* заставка показана — запоминаем до конца запуска приложения */
  if (window.markSplashShown) window.markSplashShown();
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

// карточка создания компании: если в HTML есть готовая форма — используем её,
// если нет — рисуем сами. Поле «ваше имя» в ВК не нужно: создателя вписывает профиль.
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

// кэш рисуем мгновенно и СРАЗУ снимаем загрузочный экран,
// сеть лишь тихо обновляет данные (stale-while-revalidate)
async function loadCompanies() {
  let cached = null;
  try {
    if (window.Cache && Cache.store && Cache.store.peek) cached = Cache.store.peek('companies');
    else if (window.cacheGet) { const w = cacheGet('companies'); cached = w && w.v ? w.v : null; }
  } catch (e) { cached = null; }
  if (cached && cached.length) {
    state.companies = cached;
    safeRender();
    setLoading(false);
    unblock(); /* главный экран виден до ответа сети */
  }
  setLoading(true);
  try {
    const d = await api('getCompanies');
    state.companies = d.companies || [];
    try { Cache.store.set('companies', state.companies); } catch (e) {}
    setMsg('');
  } catch (e) {
    if (cached && cached.length) setMsg('Нет связи — показаны сохранённые данные');
    else setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    unblock();
    safeRender();
  }
}

(async function () {
  /* страховка номер один: как бы ни завершились шаги ниже, экран откроется */
  setTimeout(unblock, 8000);
  try {
    await initPage();
    /* стакан — один раз за запуск: если заставка уже была,
       прячем загрузочный экран сразу, список подтянется из кэша */
    if (window.hideBootIfSplashShown) window.hideBootIfSplashShown();
  } catch (e) {
    console.log('dolzhok: старт — ошибка init:', (e && e.message) || e);
  }
  loadCompanies();
  try { loadAvatars('').then(function () { safeRender(); }); } catch (e) {}
})();
window.avatarsChanged = function () { renderCompanies(); };
