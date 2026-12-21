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
  return (Number.isInteger(v) ? v : v.toFixed(2)) + ' ₽';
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

// ---------- Личность ВК ----------
// vk_user_id и подпись приходят в адресной строке ещё до загрузки любого скрипта —
// берём их напрямую, bridge нужен только для имени и фото профиля.
window.VK_LP = {};
(function () {
  const q = new URLSearchParams(location.search);
  q.forEach(function (v, k) {
    if (k.indexOf('vk_') === 0 || k === 'sign') window.VK_LP[k] = String(v);
  });
})();
window.VK_USER_ID = String(window.VK_LP.vk_user_id || '');
window.VK_USER_NAME = '';
window.VK_USER_PHOTO = '';
window.VK_READY = new Promise(function (res) { window.__vkReady = res; });

function vkParams() {
  const out = {};
  for (const k in window.VK_LP) out[k] = window.VK_LP[k];
  return out;
}

// ---------- JSONP-транспорт (обходит CORS) ----------
let cbCounter = 0;

function api(action, params = {}) {
  return new Promise((resolve, reject) => {
    const cb = 'pkcb' + Date.now().toString(36) + (cbCounter++);
    const lp = vkParams();
    const q = new URLSearchParams(Object.assign({}, params, lp, { action: action }));
    if (!Object.keys(lp).length) q.set('key', KEY); // вне ВК — доступ по ключу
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

// ---------- Шапка «Должок! ☝️» ----------
function injectHeader() {
  if (document.getElementById('pk-header')) return;
  const bar = document.createElement('div');
  bar.id = 'pk-header';
  const path = (location.pathname.split('/').pop() || 'index.html');
  let back = '';
  if (path.indexOf('company') === 0) {
    back = '<a class="pk-back" href="./index.html" aria-label="Назад">&#8592;</a>';
  } else if (path.indexOf('event') === 0) {
    const cid = new URLSearchParams(location.search).get('companyId') || '';
    back = '<a class="pk-back" href="./company.html?id=' + encodeURIComponent(cid) + '" aria-label="Назад">&#8592;</a>';
  }
  bar.innerHTML =
    '<div class="pk-head">' +
      (back || '<span class="pk-back-spacer"></span>') +
      '<div class="pk-title">Должок! &#9757;</div>' +
      '<span class="pk-me" id="pk-me"></span>' +
    '</div>';
  document.body.insertBefore(bar, document.body.firstChild);
  updateHeaderAvatar();
}

function updateHeaderAvatar() {
  const el = $('pk-me');
  if (!el) return;
  el.innerHTML = avatarHtml(window.VK_USER_PHOTO, window.VK_USER_NAME || '?', 'md');
  el.title = window.VK_USER_NAME ? ('Вы вошли как ' + window.VK_USER_NAME) : '';
}

// ---------- vk-bridge: имя и фото (не обязателен) ----------
const BRIDGE_URLS = [
  'https://vk.com/js/api/bridge.js',
  'https://vk.ru/js/api/bridge.js',
  'https://unpkg.com/@vkontakte/vk-bridge/dist/index.umd.js',
  'https://cdn.jsdelivr.net/npm/@vkontakte/vk-bridge/dist/index.umd.js'
];

function loadBridge(i) {
  if (i >= BRIDGE_URLS.length) return Promise.resolve(false);
  return new Promise(function (res) {
    const s = document.createElement('script');
    const t = setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); res(false); }, 5000);
    s.onload = function () { clearTimeout(t); res(true); };
    s.onerror = function () { clearTimeout(t); if (s.parentNode) s.parentNode.removeChild(s); res(false); };
    s.src = BRIDGE_URLS[i];
    document.head.appendChild(s);
  }).then(function (ok) { return ok ? true : loadBridge(i + 1); });
}

async function startBridge() {
  let ok = false;
  try { ok = await loadBridge(0); } catch (e) {}
  if (ok && window.vkBridge) {
    try { await window.vkBridge.send('VKWebAppInit'); } catch (e) {}
    try {
      const me = await Promise.race([
        window.vkBridge.send('VKWebAppGetUserInfo'),
        new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, 6000); })
      ]);
      if (me) {
        if (!window.VK_USER_ID && me.id) window.VK_USER_ID = String(me.id);
        window.VK_USER_NAME = [me.first_name, me.last_name].filter(Boolean).join(' ');
        window.VK_USER_PHOTO = me.photo_200 || me.photo_100 || '';
        updateHeaderAvatar();
      }
    } catch (e) {}
  }
  if (window.__vkReady) window.__vkReady();
  // внутри ВК, но личность так и не определилась — подскажем
  if (!window.VK_USER_ID && (document.referrer || '').indexOf('vk.') !== -1) {
    setMsg('Профиль ВК не определился — закройте приложение и откройте заново', true);
  }
}

// ---------- Инициализация ----------
function initPage() {
  injectHeader();
  startBridge();
  return Promise.resolve(); // не ждём мост — страницы не должны за него цепляться
}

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
    const d = await api('getAvatars', companyId ? { companyId: companyId } : {});
    if (d && d.avatars) {
      AVATARS.company = d.avatars.company || {};
      AVATARS.participant = d.avatars.participant || {};
      AVATARS.event = d.avatars.event || {};
      cacheSet(ck, AVATARS);
      if (window.avatarsChanged) window.avatarsChanged();
    }
  } catch (e) { /* кэш остаётся */ }
  return AVATARS;
}

// ---------- Загрузка аватарок (форма в скрытый iframe, минуя CORS) ----------
function uploadAvatar(type, id, file, companyId, done) {
  const reader = new FileReader();
  reader.onload = function () {
    const form = document.createElement('form');
    form.style.display = 'none';
    form.method = 'POST';
    form.action = API_URL;
    form.target = 'pk-upload-frame';
    function add(k, v) {
      const inp = document.createElement('input');
      inp.type = 'hidden';
      inp.name = k;
      inp.value = String(v);
      form.appendChild(inp);
    }
    const lp = vkParams();
    for (const k in lp) add(k, lp[k]);
    if (!Object.keys(lp).length) add('key', KEY);
    add('action', 'setAvatar');
    add('type', type);
    add('id', id);
    add('companyId', companyId);
    add('dataUrl', reader.result);
    let frame = document.querySelector('iframe[name="pk-upload-frame"]');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.name = 'pk-upload-frame';
      frame.style.display = 'none';
      document.body.appendChild(frame);
    }
    const onMsg = function (e) {
      let data = e.data;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch (err) { return; } }
      if (!data || typeof data !== 'object') return;
      window.removeEventListener('message', onMsg);
      if (form.parentNode) form.parentNode.removeChild(form);
      if (data.error) { setMsg('Ошибка: ' + data.error, true); setLoading(false); return; }
      if (data.avatars) {
        AVATARS.company = data.avatars.company || {};
        AVATARS.participant = data.avatars.participant || {};
        AVATARS.event = data.avatars.event || {};
        cacheSet('avatars:' + (companyId ? 'c' + companyId : 'all'), AVATARS);
      }
      if (done) done();
    };
    window.addEventListener('message', onMsg);
    document.body.appendChild(form);
    form.submit();
  };
  reader.readAsDataURL(file);
}
