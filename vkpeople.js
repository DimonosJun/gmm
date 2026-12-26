/* ===== Должок! — «Добавить участников из ВК», v6 =====
   Кнопку на странице рисует company.js (data-act="vk-add"). Этот скрипт:
   - даёт ей window.vkAddParticipant(companyId, cb);
   - подстраховкой рисует свою кнопку, только если за 6 секунд
     кнопка company.js так и не появилась — чтобы кнопка была ровно одна.
   v6: при вводе текста сначала показываются совпадения из друзей,
   затем — результаты глобального поиска ВК.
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

  /* ---------- участники, уже добавленные в компанию ---------- */
  function addedVkIds() {
    const out = {};
    try {
      if (typeof state !== 'undefined' && state && state.company && state.company.participants) {
        state.company.participants.forEach(function (p) {
          if (p && p.vkId !== undefined && p.vkId !== null && p.vkId !== '') out[String(p.vkId)] = true;
        });
      }
    } catch (e) {}
    return out;
  }
  function optimisticAdd(name, vkId, photo) {
    try {
      if (typeof state !== 'undefined' && state && state.company) {
        state.company.participants.push({ id: 'tmp' + Date.now(), name: name, vkId: String(vkId), photo: photo || '' });
        if (typeof renderCompany === 'function') renderCompany();
      }
    } catch (e) {}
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

  /* совпадения по списку друзей (локально, мгновенно) */
  function filterFriends(friends, q) {
    const s = (q || '').toLowerCase();
    if (!s) return friends.slice();
    return friends.filter(function (u) {
      const n = ((u.first_name || '') + ' ' + (u.last_name || '')).toLowerCase();
      const n2 = ((u.last_name || '') + ' ' + (u.first_name || '')).toLowerCase();
      return n.indexOf(s) !== -1 || n2.indexOf(s) !== -1;
    });
  }

  /* ---------- модальное окно ---------- */
  let modal = null;
  const selected = new Map();   // uid -> {id, name, photo} — отметки живут между поисками
  let seriesConfirmed = false;  // предупреждение показываем только первому добавлению в серии
  let lastQuery = '';           // что искать при перерисовке списка
  let searchSeq = 0;            // защита от устаревших ответов

  function buildModal() {
    const ov = document.createElement('div');
    ov.className = 'vkp-overlay';
    ov.innerHTML =
      '<div class="vkp-modal">' +
        '<div class="vkp-head">Добавить участников из ВК<span class="vkp-x">✕</span></div>' +
        '<input class="vkp-search" placeholder="Имя, ID или ссылка на профиль">' +
        '<div class="vkp-results"></div>' +
        '<div class="vkp-foot">' +
          '<span class="vkp-count">Выбрано: 0</span>' +
          '<button type="button" class="vkp-add" id="vkp-add-sel" disabled>Добавить выбранных</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.classList.contains('vkp-x')) closeModal();
    });
    ov.querySelector('.vkp-add').addEventListener('click', addSelected);

    const inp = ov.querySelector('.vkp-search');
    let timer = null;
    inp.addEventListener('input', function () {
      const q = inp.value;
      renderLocal(q);                 // совпадения из друзей — сразу, без задержки
      clearTimeout(timer);
      timer = setTimeout(function () { runSearch(q); }, 400);
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        clearTimeout(timer);
        const q = inp.value;
        renderLocal(q);
        runSearch(q);
      }
    });
    modal = ov;
    return ov;
  }

  function openPicker() {
    const ov = modal || buildModal();
    ov.style.display = 'flex';
    ov.querySelector('.vkp-search').value = '';
    selected.clear();            // новая серия: отметки и предупреждение обнуляются
    seriesConfirmed = false;
    lastQuery = '';
    updateFooter();
    ov.querySelector('.vkp-results').innerHTML =
      '<div class="vkp-hint">Загружаем друзей…</div>';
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

  function renderRows(list, fset, added) {
    return list.map(function (u) {
      const name = ((u.first_name || '') + ' ' + (u.last_name || '')).trim();
      const letter = esc((name.charAt(0) || '?').toUpperCase());
      const photo = u.photo_100 || u.photo_200 || '';
      const av = photo
        ? '<span class="avatar av-md vkp-av" data-letter="' + letter + '"><img src="' + esc(photo) + '" alt="" onerror="window.__avImgFail && window.__avImgFail(this)"></span>'
        : '<span class="avatar av-md vkp-av"><span class="av-letter">' + letter + '</span></span>';
      const friendMark = fset && fset[String(u.id)] ? ' <span class="chip-sm">друг</span>' : '';
      if (added && added[String(u.id)]) {
        return '<div class="vkp-row vkp-added" data-uid="' + esc(u.id) + '">' +
          av + '<span>' + esc(name) + friendMark + ' <span class="chip-sm">уже в компании</span></span></div>';
      }
      const checked = selected.has(String(u.id)) ? ' checked' : '';
      return '<div class="vkp-row" data-uid="' + esc(u.id) + '" data-name="' + esc(name) + '" data-photo="' + esc(photo) + '">' +
        '<input type="checkbox" class="vkp-cb"' + checked + '>' +
        av + '<span>' + esc(name) + friendMark + '</span></div>';
    }).join('');
  }

  function renderLocal(q) {
    if (!modal) return;
    const box = modal.querySelector('.vkp-results');
    const query = (q || '').trim();
    loadFriends().then(function (f) {
      if (!modal || searchIsStale(q)) return;
      const added = addedVkIds();
      const fset = friendSet(f);
      if (!query) {
        box.innerHTML = f.length ? renderRows(f, fset, added) :
          '<div class="vkp-hint">Напишите имя, ID или ссылку на профиль.</div>';
        return;
      }
      const parsed = parseQuery(query);
      const hits = parsed.type === 'name' ? filterFriends(f, query) : [];
      box.innerHTML = hits.length
        ? '<div class="vkp-sect">Ваши друзья</div>' + renderRows(hits, fset, added) +
          '<div class="vkp-sect vkp-sect-wait">Ищем в ВК…</div>'
        : '<div class="vkp-hint">Ищем в ВК…</div>';
    });
  }
  function searchIsStale(q) {
    return (q || '').trim() !== lastQuery;
  }

  async function runSearch(q) {
    if (!modal) return;
    const box = modal.querySelector('.vkp-results');
    const query = (q || '').trim();
    lastQuery = query;
    const mySeq = ++searchSeq;

    if (!query) { renderLocal(''); return; }

    const f = await loadFriends();
    if (!modal || searchIsStale(query) || mySeq !== searchSeq) return;
    const fset = friendSet(f);
    const added = addedVkIds();
    const parsed = parseQuery(query);
    const localHits = parsed.type === 'name' ? filterFriends(f, query) : [];
    const shown = {}; // что уже на экране — чтобы глобальные результаты не дублировали
    let html = '';

    if (localHits.length) {
      html += '<div class="vkp-sect">Ваши друзья</div>' + renderRows(localHits, fset, added);
      localHits.forEach(function (u) { shown[String(u.id)] = true; });
    }

    /* глобальный поиск поверх */
    try {
      let list = [];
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
      if (!modal || searchIsStale(query) || mySeq !== searchSeq) return;
      const extra = list.filter(function (u) { return !shown[String(u.id)]; });
      if (extra.length) {
        html += '<div class="vkp-sect">Поиск в ВК</div>' + renderRows(extra, fset, added);
      }
    } catch (e) {
      if (!localHits.length) {
        box.innerHTML = '<div class="vkp-empty">' + esc(e.message) + '</div>';
        return;
      }
    }
    if (!modal || searchIsStale(query) || mySeq !== searchSeq) return;
    box.innerHTML = html ||
      '<div class="vkp-empty">Не нашлось. Попробуйте ID или ссылку на профиль.</div>';
  }

  /* ---------- отметки и добавление ---------- */
  function updateFooter() {
    if (!modal) return;
    const n = selected.size;
    modal.querySelector('.vkp-count').textContent = 'Выбрано: ' + n;
    const btn = modal.querySelector('.vkp-add');
    btn.disabled = !n;
    btn.textContent = n === 1 ? 'Добавить выбранного' : 'Добавить выбранных';
  }

  function toggleRow(row) {
    if (row.classList.contains('vkp-added')) return;
    const uid = String(row.getAttribute('data-uid'));
    const cb = row.querySelector('.vkp-cb');
    if (selected.has(uid)) {
      selected.delete(uid);
      if (cb) cb.checked = false;
    } else {
      selected.set(uid, {
        id: uid,
        name: row.getAttribute('data-name') || '',
        photo: row.getAttribute('data-photo') || ''
      });
      if (cb) cb.checked = true;
    }
    updateFooter();
  }

  function confirmSeries(names) {
    if (seriesConfirmed) return true;
    let msg;
    if (names.length === 1) {
      msg = 'Добавить «' + names[0] + '» участником компании? Уведомлений ему не придёт.';
    } else {
      msg = 'Добавить ' + names.length + ' участников? Уведомлений им не придёт.';
    }
    if (!window.confirm(msg)) return false;
    seriesConfirmed = true; // дальше в этой серии добавляем молча
    return true;
  }

  async function addSelected() {
    if (!modal || !selected.size) return;
    const list = Array.from(selected.values());
    if (!confirmSeries(list.map(function (p) { return p.name; }))) return;

    const btn = modal.querySelector('.vkp-add');
    btn.disabled = true;
    let ok = 0, fail = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      try {
        await api('addParticipant', {
          companyId: companyId, name: p.name, vkId: p.id, photo: p.photo
        });
        ok++;
        optimisticAdd(p.name, p.id, p.photo);
        selected.delete(p.id);
      } catch (e) {
        fail++;
      }
    }
    btn.disabled = false;
    updateFooter();

    const box = modal.querySelector('.vkp-results');
    box.innerHTML =
      '<div class="vkp-hint">Добавлено: ' + ok +
      (fail ? '. Ошибок: ' + fail : '') +
      '. Нажмите ✕, чтобы закрыть.</div>';
    if (ok > 0 && typeof window.__vkAddCb === 'function') {
      const cb = window.__vkAddCb;
      window.__vkAddCb = null;
      cb();
    }
  }

  document.addEventListener('click', function (e) {
    const row = e.target.closest('.vkp-row');
    if (row) toggleRow(row);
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
      '.vkp-results{overflow-y:auto;padding:0 14px 14px;flex:1;min-height:0;}',
      '.vkp-row{display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;cursor:pointer;}',
      '.vkp-row:hover{background:#eef4e4;}',
      '.vkp-row.vkp-added{opacity:.45;cursor:default;}',
      '.vkp-row.vkp-added:hover{background:transparent;}',
      '.vkp-cb{width:18px;height:18px;flex:0 0 auto;accent-color:#6faf7e;}',
      '.vkp-av{width:34px;height:34px;}',
      '.vkp-sect{padding:8px 0 4px;font-size:12px;font-weight:600;color:#8fa38f;text-transform:uppercase;letter-spacing:.04em;}',
      '.vkp-sect-wait{font-weight:400;text-transform:none;letter-spacing:0;}',
      '.vkp-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-top:1px solid #e3ebdd;}',
      '.vkp-count{color:#5c6f5e;font-size:13px;}',
      '.vkp-add{padding:10px 16px;font-size:14px;font-weight:600;}',
      '.vkp-add:disabled{opacity:.5;}',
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
