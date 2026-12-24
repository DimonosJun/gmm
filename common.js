/* ===== Должок! ☝️ — общий слой, v34 ===== */
(function () {
  'use strict';

  /* ---------- Настройки ---------- */
  const API_URL = 'https://script.google.com/macros/s/AKfycbyecXZ0Ju21AVyPMb5ldX_XbeKULK1S_KdLopKokDYHIQHygOtbBYaZIZIzs_Q6jI0ETQ/exec';
  const KEY = 'posidelki-2026-secret';

  const LS_LAUNCH = 'dolzhokVkLaunch';
  const LS_PROFILE = 'dolzhokVkProfile';

  /* ---------- 1. Параметры запуска ВК: из URL или из sessionStorage ---------- */
  function collectVkParams() {
    const out = {};
    const re = /(?:^|[?&#])(vk_[a-z_]+|sign)=([^&#]+)/gi;
    let m;
    while ((m = re.exec(location.href)) !== null) {
      try { out[m[1]] = decodeURIComponent(m[2]); } catch (e) { out[m[1]] = m[2]; }
    }
    return out;
  }

  let launch = collectVkParams();
  if (!launch.vk_user_id || !launch.sign) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(LS_LAUNCH) || 'null');
      if (saved && saved.vk_user_id) launch = saved;
    } catch (e) {}
  }
  if (launch.vk_user_id) {
    try { sessionStorage.setItem(LS_LAUNCH, JSON.stringify(launch)); } catch (e) {}
  }
  window.VK_SIGN_PARAMS = launch && launch.sign ? launch : null;
  window.VK_USER_ID = launch && launch.vk_user_id ? String(launch.vk_user_id) : '';

  /* ---------- 2. Профиль ВК: из sessionStorage или через мост ---------- */
  window.VK_PROFILE = null;
  try { window.VK_PROFILE = JSON.parse(sessionStorage.getItem(LS_PROFILE) || 'null'); } catch (e) {}
  if (window.VK_PROFILE && window.VK_USER_ID && String(window.VK_PROFILE.id) !== window.VK_USER_ID) {
    window.VK_PROFILE = null;
  }
  /* эти глобальные переменные читают страницы при создании компаний */
  window.VK_USER_NAME = (window.VK_PROFILE && window.VK_PROFILE.name) || '';
  window.VK_USER_PHOTO = (window.VK_PROFILE && window.VK_PROFILE.photo) || '';

  /* обещание готовности профиля: страницы ждут его перед отправкой имени,
     чтобы не записать в таблицу «Владелец» вместо настоящего имени */
  let profileReadyResolve = null;
  window.whenProfileReady = new Promise(function (resolve) { profileReadyResolve = resolve; });
  window.__profileReady = function (p) {
    if (profileReadyResolve) { profileReadyResolve(p || null); profileReadyResolve = null; }
  };
  if (window.VK_USER_NAME) window.__profileReady(window.VK_PROFILE);

  let bridgeReady = null;
  function loadBridge() {
    if (bridgeReady) return bridgeReady;
    const srcs = [
      'browser.min.js?v=1', /* локальная копия из репозитория */
      'https://cdn.jsdelivr.net/npm/@vkontakte/vk-bridge@2/dist/browser.min.js'
    ];
    bridgeReady = new Promise(function (resolve) {
      if (window.vkBridge) return resolve(true);
      let done = false;
      const finish = function (v) { if (!done) { done = true; resolve(v); } };
      (function next(i) {
        if (done) return;
        if (i >= srcs.length) return finish(false);
        const s = document.createElement('script');
        s.src = srcs[i];
        s.onload = function () { window.vkBridge && window.vkBridge.send ? finish(true) : next(i + 1); };
        s.onerror = function () { next(i + 1); };
        (document.head || document.documentElement).appendChild(s);
      })(0);
      setTimeout(function () { finish(!!window.vkBridge); }, 6000);
    });
    return bridgeReady;
  }

  function bridgeSend(method, data) {
    return loadBridge().then(function (ok) {
      if (!ok || !window.vkBridge || !window.vkBridge.send) return null;
      try {
        return window.vkBridge.send(method, data || {}).catch(function () { return null; });
      } catch (e) { return null; }
    });
  }
  window.bridgeSend = bridgeSend;

  function saveProfile(p) {
    window.VK_PROFILE = p;
    window.VK_USER_NAME = (p && p.name) || '';
    window.VK_USER_PHOTO = (p && p.photo) || '';
    try { sessionStorage.setItem(LS_PROFILE, JSON.stringify(p)); } catch (e) {}
    updateHeaderAvatar();
  }

  function fetchProfile() {
    if (!window.VK_USER_ID) { window.__profileReady(null); return; }
    /* профиль запрашиваем при каждой загрузке: ссылка на фото в ВК подписная
       (u=...) и через день-два перестаёт открываться — кэш со старой ссылкой
       показывал пустой кружок вместо фото */
    bridgeSend('VKWebAppInit', {}).then(function () {
      return bridgeSend('VKWebAppGetUserInfo', {});
    }).then(function (u) {
      if (u && (u.id || u.user_id)) {
        const photo = u.photo_200 || u.photo_100 || '';
        const name = ((u.first_name || '') + ' ' + (u.last_name || '')).trim();
        if (name) {
          saveProfile({ id: String(u.id || u.user_id), name: name, photo: photo });
          repairMe(photo);
        }
      }
    }).catch(function () {}).then(function () {
      window.__profileReady(window.VK_PROFILE); /* гарантированно снимаем ожидание */
    });
  }

  /* Самопочинка: записи, созданные до того, как клиент начал передавать
     vkName/vkPhoto, остались с именем «Владелец» и без фото. Дозаполняем их
     один раз на каждую смену фото профиля. */
  function repairMe(photo) {
    if (!window.VK_USER_ID) return;
    try {
      if (sessionStorage.getItem('dolzhokRepairedPhoto') === photo) return;
      api('repairMe', { vkName: window.VK_USER_NAME || '', vkPhoto: photo })
        .then(function () {
          try { sessionStorage.setItem('dolzhokRepairedPhoto', photo); } catch (e) {}
        })
        .catch(function () {});
    } catch (e) {}
  }

  /* ---------- 3. Шапка «Должок! ☝️» ---------- */
  function initialsFor(name) {
    const s = (name === undefined || name === null) ? '' : String(name);
    const n = s.trim();
    return n ? n.charAt(0).toUpperCase() : '?';
  }
  function meAvatarHtml() {
    const p = window.VK_PROFILE;
    if (p && p.photo) {
      return '<img class="me-photo" src="' + esc(p.photo) + '" alt="" onerror="window.__mePhotoFail && window.__mePhotoFail(this)">';
    }
    return '<span class="av-letter">' + esc(initialsFor(p && p.name)) + '</span>';
  }
  window.__mePhotoFail = function (img) {
    const box = img && img.parentNode;
    if (!box) return;
    const sp = document.createElement('span');
    sp.className = 'av-letter';
    sp.textContent = initialsFor(window.VK_PROFILE && window.VK_PROFILE.name);
    img.remove();
    box.appendChild(sp);
  };

  function buildHeader() {
    if (document.querySelector('.app-header')) return;
    const isIndex = !!document.getElementById('company-list');
    const h = document.createElement('div');
    h.className = 'app-header';
    h.innerHTML =
      (isIndex ? '<span class="app-spacer"></span>' : '<button class="app-back" type="button" title="Назад">\u2190</button>') +
      '<span class="app-title">Должок! ☝️</span>' +
      '<span class="app-avatar" id="vk-me">' + meAvatarHtml() + '</span>';
    document.body.insertBefore(h, document.body.firstChild);
    const back = h.querySelector('.app-back');
    if (back) back.addEventListener('click', function () { history.back(); });
    updateHeaderAvatar();
  }
  function updateHeaderAvatar() {
    const el = document.getElementById('vk-me');
    if (el) el.innerHTML = meAvatarHtml();
  }

  /* ---------- 4. Аватарки ---------- */
  const avStore = { company: {}, participant: {}, event: {} };
  function avFor(type, id) {
    const m = avStore[type] || {};
    return m[String(id)] || '';
  }
  function avatarHtml(url, name, size) {
    const cls = 'avatar av-' + (size || 'md');
    const letter = esc(initialsFor(name));
    if (url) {
      return '<span class="' + cls + '" data-letter="' + letter + '">' +
        '<img src="' + esc(url) + '" alt="" onerror="window.__avImgFail && window.__avImgFail(this)"></span>';
    }
    return '<span class="' + cls + '"><span class="av-letter">' + letter + '</span></span>';
  }
  window.__avImgFail = function (img) {
    const box = img && img.parentNode;
    if (!box) return;
    img.remove();
    const sp = document.createElement('span');
    sp.className = 'av-letter';
    sp.innerHTML = box.getAttribute('data-letter') || '?';
    box.appendChild(sp);
  };

  async function loadAvatars(companyId) {
    try {
      const d = await api('getAvatars', { companyId: companyId || '' });
      const a = (d && d.avatars) ? d.avatars : (d || {});
      avStore.company = a.company || {};
      avStore.participant = a.participant || {};
      avStore.event = a.event || {};
    } catch (e) {}
  }

  /* картинка ужимается до 512px JPEG — быстрее летит и не упирается в лимит 2 МБ */
  function resizeToDataUrl(file, cb) {
    try {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = function () {
        try {
          const max = 512;
          let w = img.width, h = img.height;
          if (w > max || h > max) {
            const k = max / Math.max(w, h);
            w = Math.round(w * k); h = Math.round(h * k);
          }
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          cx.fillStyle = '#fff';
          cx.fillRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          cb(cv.toDataURL('image/jpeg', 0.85));
        } catch (e) { URL.revokeObjectURL(url); cb(null); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
      img.src = url;
    } catch (e) { cb(null); }
  }

  function uploadAvatar(type, id, file, companyId, cb) {
    const fail = function (why) {
      setMsg('Не удалось загрузить аватарку: ' + why, true);
      if (cb) cb(null);
    };
    const send = function (dataUrl) {
      if (!dataUrl) { fail('файл не читается'); return; }
      api('setAvatar', { type: type, id: id, companyId: companyId || '', dataUrl: dataUrl }, { dataUrl: true })
        .then(function (d) {
          if (!d || !d.avatarOk) { fail('сервер не подтвердил сохранение'); return; }
          loadAvatars(companyId || '').then(function () {
            if (typeof window.avatarsChanged === 'function') window.avatarsChanged();
            if (cb) cb(d);
          });
        })
        .catch(function (e) { fail((e && e.message) || 'нет связи с сервером'); });
    };
    if (!file) { send(null); return; }
    resizeToDataUrl(file, function (dUrl) {
      if (dUrl) { send(dUrl); return; }
      const reader = new FileReader();
      reader.onload = function () { send(String(reader.result)); };
      reader.onerror = function () { send(null); };
      reader.readAsDataURL(file);
    });
  }

  /* ---------- 5. Сервер: JSONP для обычных команд, POST-iframe для аватарок ---------- */
  let cbSeq = 0;
  function authParams() {
    const out = {};
    if (window.VK_SIGN_PARAMS) {
      Object.keys(window.VK_SIGN_PARAMS).forEach(function (k) {
        if (k.indexOf('vk_') === 0 || k === 'sign') out[k] = window.VK_SIGN_PARAMS[k];
      });
    } else if (window.VK_USER_ID) {
      out.vk_user_id = window.VK_USER_ID;
    }
    /* ключ идёт ВСЕГДА: запасной вход, если подпись не сошлась на сервере */
    if (KEY) out.key = KEY;
    return out;
  }

  function api(action, params, opts) {
    params = params || {};
    if (opts && opts.dataUrl) return postViaIframe(Object.assign({}, params, { action: action }));
    return new Promise(function (resolve, reject) {
      const cb = 'dolzhokCb' + (++cbSeq);
      const s = document.createElement('script');
      const q = [];
      q.push('action=' + encodeURIComponent(action));
      Object.keys(params).forEach(function (k) { q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k])); });
      const auth = authParams();
      Object.keys(auth).forEach(function (k) { q.push(encodeURIComponent(k) + '=' + encodeURIComponent(auth[k])); });
      q.push('callback=' + cb);
      const timer = setTimeout(function () { cleanup(); reject(new Error('Нет связи с сервером')); }, 25000);
      function cleanup() {
        clearTimeout(timer);
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (s.parentNode) s.remove();
      }
      window[cb] = function (d) {
        cleanup();
        if (d && d.error) reject(new Error(d.error)); else resolve(d);
      };
      s.onerror = function () { cleanup(); reject(new Error('Нет связи с сервером')); };
      s.src = API_URL + '?' + q.join('&');
      (document.head || document.body).appendChild(s);
    });
  }

  function postViaIframe(params) {
    return new Promise(function (resolve, reject) {
      const fid = 'dolzhokF' + (++cbSeq);
      const fr = document.createElement('iframe');
      fr.name = fid; fr.style.display = 'none';
      document.body.appendChild(fr);
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = API_URL;
      form.target = fid;
      form.style.display = 'none';
      Object.keys(params).forEach(function (k) {
        const i = document.createElement('input');
        i.type = 'hidden'; i.name = k; i.value = String(params[k]);
        form.appendChild(i);
      });
      const auth = authParams();
      Object.keys(auth).forEach(function (k) {
        const i = document.createElement('input');
        i.type = 'hidden'; i.name = k; i.value = String(auth[k]);
        form.appendChild(i);
      });
      let done = false;
      const onMsg = function (ev) {
        if (done) return;
        const org = String(ev.origin || '');
        /* ответ ContentService приходит с домена googleusercontent.com */
        if (org.indexOf('google.com') === -1) return;
        /* сервер шлёт строку JSON — принимаем и строку, и объект */
        let obj = ev && ev.data;
        if (typeof obj === 'string') {
          try { obj = JSON.parse(obj); } catch (e) { return; }
        }
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
        done = true;
        window.removeEventListener('message', onMsg);
        setTimeout(function () { fr.remove(); }, 500);
        if (obj.error) reject(new Error(obj.error)); else resolve(obj);
      };
      window.addEventListener('message', onMsg);
      setTimeout(function () {
        if (!done) {
          done = true;
          window.removeEventListener('message', onMsg);
          fr.remove();
          reject(new Error('Сервер не ответил — попробуйте ещё раз'));
        }
      }, 20000);
      document.body.appendChild(form);
      form.submit();
    });
  }

  /* ---------- 6. Мелкая обвязка, которой пользуются все экраны ---------- */
  window.$ = window.$ || function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
      });
  }
  window.esc = esc;

  function setLoading(v) {
    const el = document.getElementById('loading');
    if (el) el.style.display = v ? 'block' : 'none';
  }
  function setMsg(text, isErr) {
    let el = document.getElementById('msg');
    if (!el) el = document.querySelector('.msg');
    if (el) {
      el.textContent = text || '';
      el.className = 'msg' + (isErr ? ' err' : '');
    }
  }
  function cacheGet(key) {
    try {
      const raw = sessionStorage.getItem('dolzhokCache:' + key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function cacheSet(key, v) {
    try { sessionStorage.setItem('dolzhokCache:' + key, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
  }
  function cacheDel(key) {
    try { sessionStorage.removeItem('dolzhokCache:' + key); } catch (e) {}
  }

  /* ---------- 7. Стили шапки, аватарок, снежинки ---------- */
  function injectStyles() {
    if (document.getElementById('dolzhok-common-style')) return;
    const st = document.createElement('style');
    st.id = 'dolzhok-common-style';
    st.textContent = [
      '.app-header{display:flex;align-items:center;gap:8px;padding:10px 4px 14px;}',
      '.app-title{margin:0 auto;font-size:22px;font-weight:700;color:#fff;white-space:nowrap;',
        'background:linear-gradient(90deg,#5a9e6f,#7a9a6d);padding:4px 14px;border-radius:10px;',
        'box-shadow:0 2px 6px rgba(58,110,70,.25);}',
      '.app-spacer{width:34px;flex:0 0 auto;}',
      '.app-back{background:none;color:#2c3a2f;font-size:24px;line-height:1;padding:4px 10px;box-shadow:none;}',
      '.app-back:hover{background:#edf4e8;transform:none;box-shadow:none;}',
      '.app-avatar{width:34px;height:34px;border-radius:50%;overflow:hidden;flex:0 0 auto;',
        'background:#fff;display:flex;align-items:center;justify-content:center;',
        'box-shadow:0 1px 4px rgba(58,92,63,.18);}',
      '.me-photo{width:100%;height:100%;object-fit:cover;display:block;}',
      '.avatar{display:inline-flex;align-items:center;justify-content:center;border-radius:50%;overflow:hidden;',
        'flex:0 0 auto;background:#e7f0dd;color:#3f7a4f;font-weight:600;}',
      '.av-sm{width:22px;height:22px;font-size:12px;}',
      '.av-md{width:34px;height:34px;font-size:15px;}',
      '.av-lg{width:48px;height:48px;font-size:20px;}',
      '.avatar img{width:100%;height:100%;object-fit:cover;display:block;}',
      '.av-letter{width:100%;height:100%;display:flex;align-items:center;justify-content:center;}',
      '.chip-sm.guest-chip{background:#efe7d6;color:#8a6d1a;font-weight:600;}',
      '.snow-btn{background:#4a90d9;box-shadow:0 2px 5px rgba(58,92,150,.22);position:relative;}',
      '.snow-btn:hover{background:#3d7fc7;box-shadow:0 3px 8px rgba(58,92,150,.28);}',
      '.snow-btn.snow-green{background:#5a9e6f;box-shadow:0 2px 5px rgba(58,110,70,.22);}',
      '.snow-btn.snow-green:hover{background:#519166;box-shadow:0 3px 8px rgba(58,110,70,.28);}',
      '.snow-btn::after{content:attr(data-tip);position:absolute;top:calc(100% + 6px);left:50%;',
        'transform:translateX(-50%);background:#2c3a2f;color:#fff;font-size:12px;padding:4px 9px;',
        'border-radius:8px;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .15s;z-index:60;}',
      '.snow-btn:hover::after{opacity:1;}'
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---------- 8. Старт страницы ---------- */
  async function initPage() {
    injectStyles();
    buildHeader();
    fetchProfile(); // имя и фото приходят фоном, но страницы умеют дожидаться (whenProfileReady)
  }

  window.api = api;
  window.initPage = initPage;
  window.loadAvatars = loadAvatars;
  window.avFor = avFor;
  window.avatarHtml = avatarHtml;
  window.uploadAvatar = uploadAvatar;
  window.setLoading = setLoading;
  window.setMsg = setMsg;
  window.cacheGet = cacheGet;
  window.cacheSet = cacheSet;
  window.cacheDel = cacheDel;
})();
