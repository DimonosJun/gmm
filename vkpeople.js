/* ===== Должок! — «Добавить участников из ВК», v5 =====
   v5: массовое добавление — чекбоксы в списке, «Выбрано: N»,
   кнопка «Добавить выбранных». Предупреждение «уведомлений не придёт»
   показывается один раз (перед первым добавлением серии), остальные
   добавляются молча. Уже добавленные в компанию друзья видны приглушённо,
   без чекбокса. Кнопку на странице рисует company.js (data-act="vk-add").
*/
(function () {
  'use strict';

  const APP_ID = 54966804; // id вашего мини-приложения
  const API_V = '5.154';

  const companyId = new URLSearchParams(location.search).get('id') || '';

  /* ---------- оформление гостевой формы (без своей кнопки) ---------- */
  function styleGuestArea() {
    const inp = document.getElementById('new-participant');
    if (inp) {
      inp.placeholder = 'Имя гостя — у него нет ВК';
      inp.classList.add('guest-sec');
      if (inp.parentNode) inp.parentNode.classList.add('guest-form');
    }
  }

  /* ---------- запасная кнопка: только если кнопка company.js не появилась ---------- */
  function makeFallbackButton() {
    if (document.getElementById('vk-add-btn')) return;
    const addBtn = document.getElementById('add-participant');
    if (!addBtn) return;
    if (!window.VK_USER_ID) return; // вне ВК кнопки нет — только гости
    if (document.querySelector('[data-act="vk-add"]')) return;

    const form = addBtn.closest('.inline') || addBtn.parentNode;
    const btn = document.createElement('button');
    btn.id = 'vk-add-btn';
    btn.type = 'button';
    btn.textContent = 'Добавить из ВК';
    form.parentNode.insertBefore(btn, form);
    btn.addEventListener('click', openPicker);
  }

  /* ---------- токен ВК ---------- */
  let tokenCache = null;
  try { tokenCache = JSON.parse(sessionStorage.getItem('dolzhokVkToken') || 'null'); } catch (e) {}

  function ensureToken() {
    if (tokenCache && tokenCache.token && Date.now() - tokenCache.t < 20 * 60 * 1000) {
      return Promise.resolve(tokenCache.token);
    }
    return bridgeSend('VKWebAppGetAuthToken', { app_id: APP_ID, scope: 'friends' }).then(function (r) {
      if (!r || !r.access_token) throw new Error('Доступ к ВК не получен');
      tokenCache = { token: r.access_token, t: Date.now() };
      try { sessionStorage.setItem('dolzhokVkToken', JSON.stringify(tokenCache)); } catch (e) {}
      return tokenCache.token;
    });
  }

  function apiCall(method, params) {
    return ensureToken().then(function (token) {
      const p = {};
      Object.keys(params).forEach(function (k) {
        if (params[k] !== undefined && params[k] !== null && params[k] !== '') p[k] = String(params[k]);
      });
      p.v = API_V;
      p.access_token = token;
      return bridgeSend('VKWebAppCallAPIMethod', { method: method, params: p }).then(function (r) {
        if (r && r.error) {
          if (r.error.error_code === 15) return null; // у пользователя закрыт профиль — пропускаем
          throw new Error(r.error.error_msg || 'Ошибка ВК');
        }
        return r;
      });
    });
  }

  let friendsCache = null;
  function loadFriends() {
    if (friendsCache) return Promise.resolve(friendsCache);
    return apiCall('friends.get', { count: 5000, fields: 'photo_100,first_name,last_name' })
      .then(function (r) {
        friendsCache = (r && r.response && r.response.items) || [];
        return friendsCache;
      })
      .catch(function () { friendsCache = []; return friendsCache; });
  }

  /* ---------- уже добавленные в компанию (по vkId из кэша страницы) ---------- */
  let existingVks = null;
  function getExistingVks() {
    if (existingVks) return existingVks;
    const s = {};
    try {
      if (typeof cacheGet === 'function') {
        const entry = cacheGet('company:' + companyId);
        const d = (entry && entry.v) ? entry.v : entry;
        const list = (d && d.participants) || [];
        list.forEach(function (p) {
          if (p && p.vkId !== undefined && p.vkId !== null && p.vkId !== '') s[String(p.vkId)] = true;
        });
      }
    } catch (e) {}
    existingVks = s;
    return s;
  }

  /* ---------- разбор строки поиска ---------- */
  function parseQuery(q) {
    q = (q || '').trim();
    let m = q.match(/(?:vk\.com|vk\.ru)\/([A-Za-z0-9_.\-]+)/i);
    if (m) q = m[1];
    m = q.match(/^id(\d+)$/i);
    if (m) return { type: 'id', id: m[1] };
    if (/^\d{4,}$/.test(q)) return { type: 'id', id: q };
    if (/^[A-Za-z0-9_.\-]+$/.test(q) && /\./.test(q) === false && /^[_a-zA-Z]/.test(q)) {
      return { type: 'screen', q: q };
    }
    return { type: 'name', q: q };
  }

  /* ---------- модальное окно ---------- */
  let modal = null;
  let sel = {};          // uid -> { name, photo } — выбранные для массового добавления
  let warnedOnce = false; // предупреждение о «уведомлений не придёт» — один раз

  function buildModal() {
    const ov = document.createElement('div');
    ov.className = 'vkp-overlay';
    ov.innerHTML =
      '<div class="vkp-modal">' +
        '<div class="vkp-head">Добавить участников из ВК<span class="vkp-x">✕</span></div>' +
        '<input class="vkp-search" placeholder="Имя, ID или ссылка на профиль">' +
        '<div class="vkp-results"><div class="vkp-hint">Введите имя или ссылку на профиль. ' +
        'Совпадения из друзей поднимутся вверх.</div></div>' +
        '<div class="vkp-bar"><span class="vkp-count">Выбрано: 0</span>' +
        '<button type="button" class="vkp-go" disabled>Добавить выбранных</button></div>' +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.classList.contains('vkp-x')) closeModal();
    });
    const inp = ov.querySelector('.vkp-search');
    let timer = null;
    inp.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { runSearch(inp.value); }, 400);
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { clearTimeout(timer); runSearch(inp.value); }
    });
    ov.querySelector('.vkp-go').addEventListener('click', addSelected);
    modal = ov;
    return ov;
  }

  function openPicker() {
    const ov = modal || buildModal();
    sel = {};
    ov.style.display = 'flex';
    ov.querySelector('.vkp-search').value = '';
    ov.querySelector('.vkp-results').innerHTML =
      '<div class="vkp-hint">Загружаем друзей…</div>';
    updateBar('');
    loadFriends().then(function (f) {
      if (!modal) return;
      modal.querySelector('.vkp-results').innerHTML =
        (f.length ? renderRows(f, friendSet(f)) :
          '<div class="vkp-hint">Напишите имя, ID или ссылку на профиль.</div>');
    }).catch(function (e) {
      if (modal) modal.querySelector('.vkp-results').innerHTML =
        '<div class="vkp-empty">' + esc(e.message) + '</div>';
    });
  }
  function closeModal() {
    if (modal) modal.style.display = 'none';
  }

  function friendSet(list) {
    const s = {};
    list.forEach(function (u) { s[String(u.id)] = true; });
    return s;
  }

  function updateBar(resultMsg) {
    if (!modal) return;
    const n = Object.keys(sel).length;
    const count = modal.querySelector('.vkp-count');
    const go = modal.querySelector('.vkp-go');
    if (count) count.textContent = resultMsg || ('Выбрано: ' + n);
    if (go) {
      go.disabled = n === 0;
      go.textContent = n === 1 ? 'Добавить выбранного' : 'Добавить выбранных';
    }
  }

  function renderRows(list, fset) {
    const existing = getExistingVks();
    return list.map(function (u) {
      const name = ((u.first_name || '') + ' ' + (u.last_name || '')).trim();
      const letter = esc((name.charAt(0) || '?').toUpperCase());
      const photo = u.photo_100 || u.photo_200 || '';
      const av = photo
        ? '<span class="avatar av-md vkp-av" data-letter="' + letter + '"><img src="' + esc(photo) + '" alt="" onerror="window.__avImgFail && window.__avImgFail(this)"></span>'
        : '<span class="avatar av-md vkp-av"><span class="av-letter">' + letter + '</span></span>';
      const friendMark = fset && fset[String(u.id)] ? ' <span class="chip-sm">друг</span>' : '';
      if (existing[String(u.id)]) {
        return '<div class="vkp-row vkp-in" data-uid="' + esc(u.id) + '" data-name="' + esc(name) + '" data-photo="' + esc(photo) + '">' +
          av + '<span>' + esc(name) + friendMark + ' <span class="chip-sm">уже в компании</span></span></div>';
      }
      const isSel = sel[String(u.id)] ? ' vkp-sel' : '';
      return '<div class="vkp-row' + isSel + '" data-uid="' + esc(u.id) + '" data-name="' + esc(name) + '" data-photo="' + esc(photo) + '">' +
        '<span class="vkp-check" aria-hidden="true"></span>' +
        av + '<span>' + esc(name) + friendMark + '</span></div>';
    }).join('');
  }

  async function runSearch(q) {
    if (!modal) return;
    const box = modal.querySelector('.vkp-results');
    const query = (q || '').trim();
    if (!query) return;
    box.innerHTML = '<div class="vkp-hint">Ищем…</div>';
    let list = [];
    try {
      const parsed = parseQuery(query);
      if (parsed.type === 'id') {
        const r = await apiCall('users.get', { user_ids: parsed.id, fields: 'photo_100' });
        list = (r && r.response) || [];
      } else if (parsed.type === 'screen') {
        const r = await apiCall('utils.resolveScreenName', { screen_name: parsed.q });
        if (r && r.response && r.response.type === 'user') {
          const g = await apiCall('users.get', { user_ids: r.response.object_id, fields: 'photo_100' });
          list = (g && g.response) || [];
        }
      } else {
        const r = await apiCall('users.search', { q: parsed.q, count: 30, fields: 'photo_100' });
        list = (r && r.response && r.response.items) || [];
      }
    } catch (e) {
      box.innerHTML = '<div class="vkp-empty">' + esc(e.message) + '</div>';
      return;
    }
    const f = await loadFriends();
    const fset = friendSet(f);
    const friends = list.filter(function (u) { return fset[String(u.id)]; });
    const others = list.filter(function (u) { return !fset[String(u.id)]; });
    const merged = friends.concat(others).filter(function (u, i, arr) {
      return arr.findIndex(function (x) { return String(x.id) === String(u.id); }) === i;
    });
    box.innerHTML = merged.length
      ? renderRows(merged, fset)
      : '<div class="vkp-empty">Не нашлось. Попробуйте ID или ссылку на профиль.</div>';
  }

  /* ---------- массовое добавление ---------- */
  async function addSelected() {
    const items = Object.keys(sel).map(function (uid) { return sel[uid]; });
    if (!items.length) return;
    if (!warnedOnce) {
      const ok = window.confirm('Добавить «' + items[0].name + '» участником компании? Уведомлений ему не придёт.');
      if (!ok) return;
      warnedOnce = true;
    }
    let added = 0, failed = 0;
    for (let i = 0; i < items.length; i++) {
      try {
        await api('addParticipant', { companyId: companyId, name: items[i].name, vkId: items[i].uid, photo: items[i].photo });
        added++;
      } catch (e) {
        failed++;
      }
    }
    sel = {};
    existingVks = null;
    if (modal) {
      const box = modal.querySelector('.vkp-results');
      if (box) {
        const rows = box.querySelectorAll('.vkp-row');
        rows.forEach(function (row) { row.classList.remove('vkp-sel'); });
      }
      updateBar(failed
        ? ('Добавлено: ' + added + (added ? '. ' : '') + 'Ошибок: ' + failed)
        : ('Добавлено: ' + added));
    }
    if (added && typeof window.__vkAddCb === 'function') window.__vkAddCb();
    else if (added) location.reload();
  }

  /* клик по строке: ставим/снимаем галку (уже добавленные не трогаем) */
  document.addEventListener('click', function (e) {
    const row = e.target.closest('.vkp-row');
    if (!row || !modal) return;
    if (row.classList.contains('vkp-in')) return;
    const uid = row.getAttribute('data-uid');
    if (!uid) return;
    if (row.classList.contains('vkp-sel')) {
      delete sel[uid];
      row.classList.remove('vkp-sel');
    } else {
      sel[uid] = { uid: uid, name: row.getAttribute('data-name') || '', photo: row.getAttribute('data-photo') || '' };
      row.classList.add('vkp-sel');
    }
    updateBar('');
  });

  /* ---------- стили окна ---------- */
  function injectVkpStyles() {
    if (document.getElementById('vkp-style')) return;
    const st = document.createElement('style');
    st.id = 'vkp-style';
    st.textContent = [
      '#vk-add-btn{display:block;width:100%;padding:12px 16px;font-size:15px;font-weight:600;margin-bottom:10px;}',
      '#add-participant.guest-sec{padding:7px 12px;font-size:13px;box-shadow:none;}',
      'input.guest-sec{background:#f3f6ee;border-color:#cdd8c6;color:#5c6f5e;}',
      '.guest-form{opacity:.9;}',
      '.vkp-overlay{position:fixed;inset:0;background:rgba(20,30,20,.45);z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;}',
      '.vkp-modal{background:#fffdf6;border-radius:16px;max-width:420px;width:100%;max-height:72vh;display:flex;flex-direction:column;box-shadow:0 10px 40px rgba(0,0,0,.25);}',
      '.vkp-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;font-weight:600;color:#234030;}',
      '.vkp-x{cursor:pointer;color:#8fa38f;padding:2px 8px;}',
      '.vkp-search{margin:0 14px 10px;padding:10px;border:1px solid #c9d6c3;border-radius:10px;font-size:14px;background:#fff;}',
      '.vkp-search:focus{outline:none;border-color:#6faf7e;box-shadow:0 0 0 3px rgba(111,175,126,.18);}',
      '.vkp-results{overflow-y:auto;padding:0 14px 10px;flex:1 1 auto;min-height:0;}',
      '.vkp-row{display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;cursor:pointer;}',
      '.vkp-row:hover{background:#eef4e4;}',
      '.vkp-row.vkp-in{cursor:default;}',
      '.vkp-row.vkp-in:hover{background:transparent;}',
      '.vkp-row.vkp-in{opacity:.55;}',
      '.vkp-check{width:20px;height:20px;border:2px solid #6faf7e;border-radius:6px;flex:0 0 auto;background:#fff;box-sizing:border-box;position:relative;}',
      '.vkp-check:after{content:"\\2713";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:700;opacity:0;}',
      '.vkp-row.vkp-sel .vkp-check{background:#6faf7e;}',
      '.vkp-row.vkp-sel .vkp-check:after{opacity:1;}',
      '.vkp-av{width:34px;height:34px;}',
      '.vkp-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px 12px;border-top:1px solid #e4ecdd;flex:0 0 auto;}',
      '.vkp-count{color:#234030;font-weight:600;font-size:14px;}',
      '.vkp-go{padding:9px 16px;font-size:14px;font-weight:600;border-radius:10px;border:none;background:#6faf7e;color:#fff;cursor:pointer;}',
      '.vkp-go:disabled{background:#cdd8c6;cursor:default;}',
      '.vkp-empty,.vkp-hint{color:#8fa38f;padding:10px 0;font-size:14px;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- то, чего ждёт company.js ---------- */
  window.vkAddParticipant = function (companyIdArg, cb) {
    window.__vkAddCb = cb || null;
    openPicker();
  };
  window.openPicker = openPicker;
  window.vkPeopleOpenPicker = openPicker;
  window.vkAddFromVK = openPicker;

  injectVkpStyles();
  // сторож: ждём кнопку company.js до 6 секунд; не дождались — рисуем свою запасную
  function watchButton() {
    let tries = 0;
    const timer = setInterval(function () {
      tries++;
      if (document.querySelector('[data-act="vk-add"]')) { clearInterval(timer); styleGuestArea(); return; }
      if (tries >= 12) {
        clearInterval(timer);
        styleGuestArea();
        if (window.VK_USER_ID) makeFallbackButton();
      }
    }, 500);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watchButton);
  } else {
    watchButton();
  }
})();
