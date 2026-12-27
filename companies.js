/* companies.js: cache-first + стакан один раз за запуск (v29) */
console.log('dolzhok: companies — cache-first активен');
let ready = false;
const state = { companies: [] };

function unblock() {
  if (ready) return;
  ready = true;
  try {
    if (window.hideBoot) window.hideBoot();
    else {
      const b = $('boot'); if (b) b.style.display = 'none';
      const m = $('main'); if (m) m.style.display = 'block';
    }
    if (window.markSplashShown) window.markSplashShown();
  } catch (e) {}
}

// аватар компании с подстраховкой: если модуль аватарок ещё не загрузился,
// рисуем цветную заглушку с инициалом, а не роняем весь рендер
function companyAvatarSafe(c) {
  try {
    if (typeof avatarHtml === 'function' && typeof avFor === 'function') {
      return avatarHtml(avFor('company', c.id), c.name, 'md');
    }
  } catch (e) {}
  return '<span class="avatar av-md"><span class="av-letter">' + esc(initialsFor(c.name)) + '</span></span>';
}

function renderCompanies() {
  const box = $('company-list');
  if (!box) return;
  if (!state.companies.length) {
    box.innerHTML = '<div class="empty">Пока вы ни в одной компании.<br>Создайте свою — или попросите близких добавить вас в их.</div>';
  } else {
    box.innerHTML = state.companies.map(c =>
      '<div class="row">' +
        '<a class="row-title av-wrap" href="./company.html?id=' + encodeURIComponent(c.id) + '">' +
          companyAvatarSafe(c) +
          '<span>' + esc(c.name) + '</span>' +
        '</a>' +
        (c.owner ? '<span class="muted">' + esc(c.owner) + '</span>' : '') +
      '</div>'
    ).join('');
  }
  ensureCreateCard();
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
    renderCompanies();
  }
}

// кэш рисуем мгновенно и СРАЗУ снимаем загрузочный экран,
// сеть лишь тихо обновляет данные (stale-while-revalidate).
// Кнопка ↻ (force) пропускает кэш и тянет данные только с сервера.
async function loadCompanies() {
  let forced = false;
  try {
    forced = !!(window.isForceRefresh && window.isForceRefresh());
    if (forced && window.clearForceRefresh) window.clearForceRefresh();
  } catch (e) {}

  let cached = null;
  try { cached = (window.Cache && Cache.store) ? Cache.store.peek('companies') : null; }
  catch (e) { cached = null; }

  if (!forced && cached && cached.length) {
    try {
      state.companies = cached;
      renderCompanies();
      setLoading(false);
      unblock(); /* главный экран виден до ответа сети */
    } catch (e) {
      unblock();
      renderCompanies();
    }
  }
  setLoading(true);
  try {
    const d = await api('getCompanies');
    state.companies = d.companies || [];
    try { Cache.store.set('companies', state.companies); } catch (e) {}
    setMsg('');
  } catch (e) {
    if (!forced && cached && cached.length) setMsg('Нет связи — показаны сохранённые данные');
    else setMsg('Ошибка: ' + e.message, true);
  } finally {
    setLoading(false);
    unblock();
    renderCompanies();
  }
}

(async function () {
  setTimeout(unblock, 15000); /* страховка: страница развернётся, даже если что-то выше упало */
  try { await initPage(); } catch (e) { unblock(); }
  loadCompanies();
  try { loadAvatars('').then(function () { renderCompanies(); }); } catch (e) {}
})();
window.avatarsChanged = function () { renderCompanies(); };
