const API_URL = 'https://script.google.com/macros/s/AKfycbyecXZ0Ju21AVyPMb5ldX_XbeKULK1S_KdLopKokDYHIQHygOtbBYaZIZIzs_Q6jI0ETQ/exec';
const KEY = 'posidelki-2026-secret';
const CACHE_TTL = 60000;

function $(id) { return document.getElementById(id); }

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmt(n) {
  const v = Math.round(n * 100) / 100;
  return (Number.isInteger(v) ? v : v.toFixed(2)) + ' \u20BD';
}

function setMsg(t, isErr) {
  const m = $('msg');
  if (!m) return;
  m.textContent = t || '';
  m.className = isErr ? 'msg err' : 'msg';
}

function setLoading(on) {
  const l = $('loading');
  if (l) l.style.display = on ? 'inline' : 'none';
}

// ---------- Личность ВК: читаем из параметров запуска (мгновенно, без моста) ----------
(function readVkLaunch() {
  window.vkParams = {};
  try {
    const q = new URLSearchParams(location.search);
    q.forEach(function (v, k) {
      if (k === 'sign' || k.indexOf('vk_') === 0) window.vkParams[k] = v;
    });
    const uid = q.get('vk_user_id');
    if (uid) {
      window.VK_USER_ID = String(uid);
      window.IN_VK = true;
    }
  } catch (e) { /* вне браузера с URLSearchParams — значит вне ВК */ }
})();

// ---------- JSONP-транспорт (обходит CORS) ----------
let cbCounter = 0;

function api(action, params = {}) {
  return new Promise((resolve, reject) => {
    const cb = 'pkcb' + Date.now().toString(36) + (cbCounter++);
    const q = new URLSearchParams({ action: action });
    Object.keys(params).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null) q.set(k, params[k]);
    });
    if (window.IN_VK) {
      // в ВК: подписанные параметры запуска вместо клиентского ключа
      Object.keys(window.vkParams).forEach(function (k) { q.set(k, window.vkParams[k]); });
    } else {
      q.set('key', KEY); // прямой доступ вне ВК — старый путь
    }
    q.set('callback', cb); // без этого сервер отдаёт голый JSON — браузер его не исполняет
    q.set('_', Date.now().toString(36) + Math.random().toString(36).slice(2)); // ломает кэш Google
    const s = document.createElement('script');
    const timer = setTimeout(() => { cleanup(); reject(new Error('Не дождался ответа')); }, 30000);
    function cleanup() {
      clearTimeout(timer);
      try { delete window[cb]; } catch (e) { window[cb] = undefined; }
      if (s.parentNode) s.parentNode.removeChild(s);
    }
    window[cb] = function (data) {
      cleanup();
      if (data && data.error) reject(new Error(data.error));
      else resolve(data);
    };
    s.onerror = function () { cleanup(); reject(new Error('Ошибка сети')); };
    s.src = API_URL + '?' + q.toString();
    document.head.appendChild(s);
  });
}

// ---------- Кэш с TTL ----------
function cacheGet(k) {
  try {
    const raw = localStorage.getItem('pk:' + k);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}

function cacheSet(k, v) {
  try { localStorage.setItem('pk:' + k, JSON.stringify({ t: Date.now(), v: v })); } catch (e) {}
}

function isFresh(entry) {
  return !!(entry && entry.t && (Date.now() - entry.t) < CACHE_TTL);
}

function cacheDel(k) {
  try { localStorage.removeItem('pk:' + k); } catch (e) {}
}

// ---------- Инициализация: НИЧЕГО не ждёт ----------
function initPage() {
  // страховка: экран загрузки не может остаться навсегда
  setTimeout(function () {
    const b = $('boot');
    if (b && b.style.display !== 'none') b.style.display = 'none';
    const m = $('main');
    if (m && m.style.display === 'none') m.style.display = 'block';
  }, 5000);
  return Promise.resolve();
}

window.VK_READY = Promise.resolve();

// ---------- Шапка «Должок! ☝️» (стили рисует сама — от style.css не зависит) ----------
(function mountHeaderStyles() {
  const st = document.createElement('style');
  st.textContent =
    '#pk-header{margin:-12px -12px 12px;padding:0 12px}' +
    '#pk-hbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 4px}' +
    '#pk-hleft{flex:0 0 34px;min-height:1px}' +
    '.pk-back{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;' +
      'border-radius:10px;background:#fffdf6;color:#3f6a4c;font-size:22px;line-height:1;' +
      'box-shadow:0 1px 4px rgba(58,92,63,.12);text-decoration:none}' +
    '.pk-back:active{transform:translateY(1px)}' +
    '#pk-title-wrap{flex:1 1 auto;display:flex;justify-content:center;pointer-events:none}' +
    '.pk-title{background:#7a9a6d;color:#fffdf6;font-weight:700;font-size:21px;letter-spacing:.3px;' +
      'padding:5px 18px;border-radius:12px;white-space:nowrap;transform:rotate(-1deg);' +
      'box-shadow:0 2px 6px rgba(58,92,63,.22)}' +
    '#pk-hright{flex:0 0 34px;display:flex;justify-content:flex-end}' +
    '.pk-av{width:34px;height:34px;border-radius:50%;object-fit:cover;box-shadow:0 1px 4px rgba(58,92,63,.18)}' +
    '.pk-av-fallback{width:34px;height:34px;border-radius:50%;background:#7a9a6d;color:#fffdf6;' +
      'display:inline-flex;align-items:center;justify-content:center;font-size:15px;font-weight:600}';
  document.head.appendChild(st);
})();

function mountHeader() {
  if (document.getElementById('pk-header')) return;
  const h = document.createElement('div');
  h.id = 'pk-header';
  const isIndex = !document.querySelector('a.back');
  h.innerHTML =
    '<div id="pk-hbar">' +
      '<span id="pk-hleft">' + (isIndex ? '' : '<a class="pk-back" href="./index.html">&lsaquo;</a>') + '</span>' +
      '<span id="pk-title-wrap"><span class="pk-title">\u0414\u043E\u043B\u0436\u043E\u043A! \u261D\uFE0F</span></span>' +
      '<span id="pk-hright"><span class="pk-av-fallback">?</span></span>' +
    '</div>';
  document.body.insertBefore(h, document.body.firstChild);
}

function setHeaderAvatar(url, initials) {
  const el = document.getElementById('pk-hright');
  if (!el) return;
  el.innerHTML = url
    ? '<img class="pk-av" src="' + esc(url) + '" alt="">'
    : '<span class="pk-av-fallback">' + esc(initials || '?') + '</span>';
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountHeader);
} else {
  mountHeader();
}

// ---------- Мост ВК: грузится в фоне, только ради имени и фото ----------
(function loadBridge() {
  const CDNS = [
    'https://unpkg.com/@vkontakte/vk-bridge/dist/browser.min.js',
    'https://cdn.jsdelivr.net/npm/@vkontakte/vk-bridge/dist/browser.min.js'
  ];
  let i = 0;
  function tryNext() {
    if (i >= CDNS.length) return;
    const s = document.createElement('script');
    s.src = CDNS[i++];
    s.onload = function () {
      if (!window.vkBridge || !window.IN_VK) return;
      try {
        window.vkBridge.send('VKWebAppInit').catch(function () {});
        window.vkBridge.send('VKWebAppGetUserInfo').then(function (u) {
          if (!u) return;
          window.VK_USER_INFO = u;
          if (u.id) window.VK_USER_ID = String(u.id);
          const words = String(u.first_name || '').trim();
          setHeaderAvatar(u.photo_200 || u.photo_100 || '', (words ? words.charAt(0).toUpperCase() : '?'));
        }).catch(function () {});
      } catch (e) {}
    };
    s.onerror = tryNext;
    document.head.appendChild(s);
  }
  tryNext();
})();

// ---------- Аватарки ----------
const AV_COLORS = [
  ['#5b8ff9', '#ffffff'], ['#5ad8a6', '#ffffff'], ['#5d7092', '#ffffff'],
  ['#f6bd16', '#5b3a00'], ['#e8684a', '#ffffff'], ['#6dc8ec', '#0b3a4a'],
  ['#9270ca', '#ffffff'], ['#ff9d4d', '#5b2a00'], ['#269a99', '#ffffff'], ['#ff99c5', '#5b1030']
];

function avInitials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) {
    const w = words[0];
    return w.charAt(0).toUpperCase() + (w.charAt(1) || '');
  }
  return words[0].charAt(0).toUpperCase() + words[1].charAt(0).toUpperCase();
}

function avColor(name) {
  let h = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AV_COLORS[h % AV_COLORS.length];
}

function avatarHtml(url, name, size) {
  const cls = 'avatar av-' + (size || 'md');
  if (url) return '<img class="' + cls + '" src="' + esc(url) + '" alt="">';
  const c = avColor(name);
  return '<span class="' + cls + '" style="background:' + c[0] + ';color:' + c[1] + '">' + esc(avInitials(name)) + '</span>';
}

const AVATARS = { company: {}, participant: {}, event: {} };

function avFor(type, id) {
  return (AVATARS[type] && AVATARS[type][String(id)]) || '';
}

async function loadAvatars(companyId) {
  const ck = 'avatars:' + (companyId ? 'c' + companyId : 'all');
  const entry = cacheGet(ck);
  if (entry && entry.v) {
    // мгновенная отрисовка из кэша
    AVATARS.company = entry.v.company || {};
    if (companyId) {
      AVATARS.participant = entry.v.participant || {};
      AVATARS.event = entry.v.event || {};
    }
  }
  try {
    const d = await api('getAvatars', { companyId: companyId || '' });
    if (d && d.avatars) {
      AVATARS.company = d.avatars.company || {};
      if (companyId) {
        AVATARS.participant = d.avatars.participant || {};
        AVATARS.event = d.avatars.event || {};
      }
      cacheSet(ck, AVATARS);
      // если на странице что-то уже нарисовано — перерисуем со свежими аватарками
      if (window.avatarsChanged) window.avatarsChanged();
    }
  } catch (e) { /* нет связи — показываем сохранённые */ }
}

// Режем по центру до квадрата 256x256 и шлём POST-формой (JSONP не тянет файлы)
function downscaleImage(file, cb) {
  const reader = new FileReader();
  reader.onload = function () {
    const img = new Image();
    img.onload = function () {
      const side = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
      cb(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = function () { cb(''); };
    img.src = reader.result;
  };
  reader.onerror = function () { cb(''); };
  reader.readAsDataURL(file);
}

function uploadAvatar(type, id, file, companyId, done) {
  downscaleImage(file, function (dataUrl) {
    if (!dataUrl) { if (done) done({ error: 'Не удалось обработать картинку' }); return; }
    const form = new FormData();
    form.append('action', 'setAvatar');
    form.append('type', type);
    form.append('id', id);
    if (companyId) form.append('companyId', companyId);
    form.append('dataUrl', dataUrl);
    if (window.IN_VK) {
      Object.keys(window.vkParams).forEach(function (k) { form.append(k, window.vkParams[k]); });
    } else {
      form.append('key', KEY);
    }
    form.append('_', Date.now().toString(36));
    fetch(API_URL, { method: 'POST', body: form })
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        let d;
        try { d = JSON.parse(txt); } catch (e) { d = { error: 'Странный ответ сервера' }; }
        if (done) done(d);
      })
      .catch(function () { if (done) done({ error: 'Ошибка сети' }); });
  });
}
