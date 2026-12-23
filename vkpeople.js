/* ===== Должок! — «Добавить участника из ВК», v4 =====
   Кнопку на странице рисует company.js (data-act="vk-add"). Этот скрипт:
   - даёт ей window.vkAddParticipant(companyId, cb);
   - подстраховкой рисует свою кнопку, только если за 6 секунд
     кнопка company.js так и не появилась — чтобы кнопка была ровно одна.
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
      inp.placeholder = '\u0418\u043c\u044f \u0433\u043e\u0441\u0442\u044f \u2014 \u0443 \u043d\u0435\u0433\u043e \u043d\u0435\u0442 \u0412\u041a';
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
    btn.textContent = '\u0414\u043e\u0431\u0430\u0432\u0438\u0442\u044c \u0438\u0437 \u0412\u041a';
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
      if (!r || !r.access_token) throw new Error('\u0414\u043e\u0441\u0442\u0443\u043f \u043a \u0412\u041a \u043d\u0435 \u043f\u043e\u043b\u0443\u0447\u0435\u043d');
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
          throw new Error(r.error.error_msg || '\u041e\u0448\u0438\u0431\u043a\u0430 \u0412\u041a');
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
  function buildModal() {
    const ov = document.createElement('div');
    ov.className = 'vkp-overlay';
    ov.innerHTML =
      '<div class="vkp-modal">' +
        '<div class="vkp-head">\u0414\u043e\u0431\u0430\u0432\u0438\u0442\u044c \u0443\u0447\u0430\u0441\u0442\u043d\u0438\u043a\u0430 \u0438\u0437 \u0412\u041a<span class="vkp-x">\u2715</span></div>' +
        '<input class="vkp-search" placeholder="\u0418\u043c\u044f, ID \u0438\u043b\u0438 \u0441\u0441\u044b\u043b\u043a\u0430 \u043d\u0430 \u043f\u0440\u043e\u0444\u0438\u043b\u044c">' +
        '<div class="vkp-results"><div class="vkp-hint">\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0438\u043c\u044f \u0438\u043b\u0438 \u0441\u0441\u044b\u043b\u043a\u0443 \u043d\u0430 \u043f\u0440\u043e\u0444\u0438\u043b\u044c. ' +
        '\u0421\u043e\u0432\u043f\u0430\u0434\u0435\u043d\u0438\u044f \u0438\u0437 \u0434\u0440\u0443\u0437\u0435\u0439 \u043f\u043e\u0434\u043d\u0438\u043c\u0443\u0442\u0441\u044f \u0432\u0432\u0435\u0440\u0445.</div></div>' +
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
    modal = ov;
    return ov;
  }

  function openPicker() {
    const ov = modal || buildModal();
    ov.style.display = 'flex';
    ov.querySelector('.vkp-search').value = '';
    ov.querySelector('.vkp-results').innerHTML =
      '<div class="vkp-hint">\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043c \u0434\u0440\u0443\u0437\u0435\u0439\u2026</div>';
    loadFriends().then(function (f) {
      if (!modal) return;
      modal.querySelector('.vkp-results').innerHTML =
        (f.length ? renderRows(f, friendSet(f)) :
          '<div class="vkp-hint">\u041d\u0430\u043f\u0438\u0448\u0438\u0442\u0435 \u0438\u043c\u044f, ID \u0438\u043b\u0438 \u0441\u0441\u044b\u043b\u043a\u0443 \u043d\u0430 \u043f\u0440\u043e\u0444\u0438\u043b\u044c.</div>');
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

  function renderRows(list, fset) {
    return list.map(function (u) {
      const name = ((u.first_name || '') + ' ' + (u.last_name || '')).trim();
      const letter = esc((name.charAt(0) || '?').toUpperCase());
      const photo = u.photo_100 || u.photo_200 || '';
      const av = photo
        ? '<span class="avatar av-md vkp-av" data-letter="' + letter + '"><img src="' + esc(photo) + '" alt="" onerror="window.__avImgFail && window.__avImgFail(this)"></span>'
        : '<span class="avatar av-md vkp-av"><span class="av-letter">' + letter + '</span></span>';
      const friendMark = fset && fset[String(u.id)] ? ' <span class="chip-sm">\u0434\u0440\u0443\u0433</span>' : '';
      return '<div class="vkp-row" data-uid="' + esc(u.id) + '" data-name="' + esc(name) + '" data-photo="' + esc(photo) + '">' +
        av + '<span>' + esc(name) + friendMark + '</span></div>';
    }).join('');
  }

  async function runSearch(q) {
    if (!modal) return;
    const box = modal.querySelector('.vkp-results');
    const query = (q || '').trim();
    if (!query) return;
    box.innerHTML = '<div class="vkp-hint">\u0418\u0449\u0435\u043c\u2026</div>';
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
      : '<div class="vkp-empty">\u041d\u0435 \u043d\u0430\u0448\u043b\u043e\u0441\u044c. \u041f\u043e\u043f\u0440\u043e\u0431\u0443\u0439\u0442\u0435 ID \u0438\u043b\u0438 \u0441\u0441\u044b\u043b\u043a\u0443 \u043d\u0430 \u043f\u0440\u043e\u0444\u0438\u043b\u044c.</div>';
  }

  function addPerson(row) {
    const id = row.getAttribute('data-uid');
    const name = row.getAttribute('data-name');
    const photo = row.getAttribute('data-photo');
    if (!id || !name) return;
    if (!window.confirm('\u0414\u043e\u0431\u0430\u0432\u0438\u0442\u044c \u00ab' + name + '\u00bb \u0443\u0447\u0430\u0441\u0442\u043d\u0438\u043a\u043e\u043c \u043a\u043e\u043c\u043f\u0430\u043d\u0438\u0438? \u0423\u0432\u0435\u0434\u043e\u043c\u043b\u0435\u043d\u0438\u0439 \u0435\u043c\u0443 \u043d\u0435 \u043f\u0440\u0438\u0434\u0451\u0442.')) return;
    api('addParticipant', { companyId: companyId, name: name, vkId: String(id), photo: photo })
      .then(function () {
        closeModal();
        if (typeof window.__vkAddCb === 'function') { const cb = window.__vkAddCb; window.__vkAddCb = null; cb(); }
        else location.reload();
      })
      .catch(function (e) { alert('\u041e\u0448\u0438\u0431\u043a\u0430: ' + e.message); });
  }

  document.addEventListener('click', function (e) {
    const row = e.target.closest('.vkp-row');
    if (row) addPerson(row);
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
      '.vkp-results{overflow-y:auto;padding:0 14px 14px;}',
      '.vkp-row{display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;cursor:pointer;}',
      '.vkp-row:hover{background:#eef4e4;}',
      '.vkp-av{width:34px;height:34px;}',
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