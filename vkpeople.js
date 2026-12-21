// Добавление участников из ВК: поиск по ФИО (не только друзья),
// по ID или ссылке на профиль, плюс быстрый список друзей.
// Работает только внутри ВК. Подключается в company.html после common.js.
(function () {
  let token = '';
  let overlay = null;

  function parseProfileInput(s) {
    s = String(s || '').trim();
    let m = s.match(/id(\d+)/i);
    if (m) return m[1];
    if (/^\d+$/.test(s)) return s;
    m = s.match(/vk\.com\/([A-Za-z0-9_.]+)/i);
    if (m) return m[1];
    m = s.match(/@([A-Za-z0-9_.]+)/);
    if (m) return m[1];
    return /^[A-Za-z0-9_.]+$/.test(s) ? s : '';
  }

  async function ensureToken() {
    if (token) return token;
    if (!window.vkBridge || !window.VK_APP_ID) throw new Error('Приложение запущено вне ВК');
    const r = await window.vkBridge.send('VKWebAppGetAuthToken', { app_id: Number(window.VK_APP_ID), scope: 'friends' });
    token = r.access_token;
    return token;
  }

  async function callMethod(method, params) {
    const t = await ensureToken();
    // параметры VK API передаются строками
    const p = Object.assign({}, params, { access_token: t, v: '5.199' });
    const r = await window.vkBridge.send('VKWebAppCallAPIMethod', { method: method, params: p });
    if (r && r.error) throw new Error(r.error.error_msg || 'Ошибка ВК');
    return r;
  }

  let friendsCache = null;
  async function loadFriends() {
    if (friendsCache) return friendsCache;
    const r = await callMethod('friends.get', { count: '1000', fields: 'photo_100' });
    friendsCache = (r.response.items || []).map(function (u) {
      return {
        id: String(u.id),
        name: [u.first_name, u.last_name].filter(Boolean).join(' '),
        photo: u.photo_100 || '',
        friend: true
      };
    });
    return friendsCache;
  }

  async function searchUsers(q) {
    const found = [];
    const seen = {};
    function add(u) {
      if (seen[u.id]) return;
      seen[u.id] = true;
      found.push(u);
    }
    // по ID или короткому имени — прямой поиск профиля
    const direct = parseProfileInput(q);
    if (direct) {
      try {
        const r = await callMethod('users.get', { user_ids: direct, fields: 'photo_100' });
        (r.response || []).forEach(function (u) {
          add({ id: String(u.id), name: [u.first_name, u.last_name].filter(Boolean).join(' '), photo: u.photo_100 || '', friend: false, top: true });
        });
      } catch (e) {}
    }
    // глобальный поиск по ФИО по всему ВК
    const ql = q.trim().toLowerCase();
    if (ql.length >= 2) {
      try {
        const r = await callMethod('users.search', { q: q.trim(), count: '20', fields: 'photo_100' });
        (r.response.items || []).forEach(function (u) {
          add({ id: String(u.id), name: [u.first_name, u.last_name].filter(Boolean).join(' '), photo: u.photo_100 || '', friend: false });
        });
      } catch (e) {}
    }
    // друзья с совпадением — наверх списка
    try {
      const friends = await loadFriends();
      friends.filter(function (u) {
        return !seen[u.id] && (!ql || u.name.toLowerCase().indexOf(ql) !== -1);
      }).slice(0, 20).forEach(function (u) { add(Object.assign({ top: true }, u)); });
    } catch (e) {}
    return found.filter(function (u) { return u.top; }).concat(found.filter(function (u) { return !u.top; }));
  }

  function openOverlay(companyId, onDone) {
    if (overlay) overlay.remove();
    overlay = document.createElement('div');
    overlay.className = 'vk-modal';
    overlay.innerHTML =
      '<div class="vk-modal-card">' +
        '<div class="vk-modal-title">Добавить участника из ВК</div>' +
        '<input id="vk-search" placeholder="Имя, ID или ссылка на профиль" autocomplete="off">' +
        '<div class="vk-note">Человек увидит компанию, когда сам откроет приложение. Никаких уведомлений ему не придёт.</div>' +
        '<div class="vk-results" id="vk-results"></div>' +
        '<div class="inline"><button class="ghost" id="vk-close">Закрыть</button></div>' +
      '</div>';
    document.body.appendChild(overlay);
    const res = overlay.querySelector('#vk-results');
    const inp = overlay.querySelector('#vk-search');

    let timer = 0;
    function run(q) {
      res.innerHTML = '<div class="vk-spin">Ищем…</div>';
      searchUsers(q).then(function (users) {
        if (!users.length) {
          res.innerHTML = '<div class="empty">Никого не нашлось. Попробуйте ввести ID или ссылку на профиль.</div>';
          return;
        }
        res.innerHTML = users.map(function (u) {
          return '<div class="vk-row">' +
            avatarHtml(u.photo, u.name, 'md') +
            '<span class="row-title">' + esc(u.name) + (u.friend ? ' <span class="vk-friend-chip">друг</span>' : '') + '</span>' +
            '<button data-vid="' + esc(u.id) + '" data-vname="' + esc(u.name) + '" data-vphoto="' + esc(u.photo) + '">Добавить</button>' +
          '</div>';
        }).join('');
      }).catch(function (e) {
        res.innerHTML = '<div class="empty">' + esc(e.message) + '. Нажмите ещё раз и разрешите доступ к друзьям.</div>';
      });
    }

    inp.addEventListener('input', function () {
      clearTimeout(timer);
      const q = inp.value;
      timer = setTimeout(function () { run(q); }, 400);
    });

    res.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-vid]');
      if (!b) return;
      b.disabled = true;
      b.textContent = '…';
      window.api('addParticipant', {
        companyId: companyId,
        name: b.getAttribute('data-vname'),
        vkId: b.getAttribute('data-vid'),
        photo: b.getAttribute('data-vphoto'),
        weight: 1
      }).then(function () {
        const done = onDone;
        overlay.remove();
        overlay = null;
        setMsg('');
        if (done) done();
      }).catch(function (err) {
        b.disabled = false;
        b.textContent = 'Добавить';
        setMsg('Ошибка: ' + err.message, true);
      });
    });

    overlay.querySelector('#vk-close').addEventListener('click', function () {
      overlay.remove();
      overlay = null;
    });
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) { overlay.remove(); overlay = null; }
    });

    run('');
    setTimeout(function () { inp.focus(); }, 100);
  }

  window.vkAddParticipant = function (companyId, onDone) {
    if (!window.vkBridge || !vkInApp()) {
      setMsg('Добавление из ВК доступно только внутри приложения ВК', true);
      return;
    }
    openOverlay(companyId, onDone);
  };
})();
