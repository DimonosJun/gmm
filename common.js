const API_URL = 'https://script.google.com/macros/s/AKfycbyecXZ0Ju21AVyPMb5ldX_XbeKULK1S_KdLopKokDYHIQHygOtbBYaZIZIzs_Q6jI0ETQ/exec';
const KEY = 'posidelki-2026-secret'; // работает только вне ВК — при прямом запуске с десктопа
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

// ---------- ВК: мост, подпись, личность ----------
window.VK_USER_ID = '';
window.VK_USER_NAME = '';
window.VK_USER_PHOTO = '';
window.VK_APP_ID = '';
window.VK_READY = null;

// подписанные параметры запуска из адресной строки: все vk_* + sign
function vkLaunch() {
  if (window._vkLaunch) return window._vkLaunch;
  const out = {};
  const sp = new URLSearchParams(location.search);
  sp.forEach(function (v, k) {
    if (k.indexOf('vk_') === 0 || k === 'sign') out[k] = v;
  });
  window._vkLaunch = out;
  return out;
}

function vkInApp() {
  const p = vkLaunch();
  return !!(p.vk_app_id || p.sign);
}

function loadBridge() {
  return new Promise(function (resolve) {
    if (window.vkBridge) return resolve(window.vkBridge);
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/@vkontakte/vk-bridge/dist/browser.min.js';
    s.onload = function () { resolve(window.vkBridge || null); };
    s.onerror = function () { resolve(null); };
    document.head.appendChild(s);
    setTimeout(function () { resolve(window.vkBridge || null); }, 5000);
  });
}

function vkUserInfo(bridge) {
  return bridge.send('VKWebAppGetUserInfo').then(function (u) {
    window.VK_USER_ID = String(u.id || '');
    window.VK_USER_NAME = [u.first_name, u.last_name].filter(Boolean).join(' ');
    window.VK_USER_PHOTO = u.photo_100 || u.photo_200 || '';
    return u;
  }).catch(function () { return null; });
}

// ---------- Шапка «Должок! ☝️» на всех экранах ----------
function injectHeader() {
  if (document.querySelector('.app-header')) return;
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  let back = '';
  if (page.indexOf('event') === 0) {
    const cid = new URLSearchParams(location.search).get('companyId');
    if (cid) back = './company.html?companyId=' + encodeURIComponent(cid);
  } else if (page.indexOf('company') === 0) {
    back = './index.html';
  }
  const bar = document.createElement('div');
  bar.className = 'app-header';
  bar.innerHTML =
    (back ? '<a class="hdr-back" href="' + esc(back) + '" aria-label="Назад">&#8592;</a>' : '<span class="hdr-spacer"></span>') +
    '<div class="hdr-title">Должок! \u261d\uFE0F</div>' +
    '<span class="hdr-user" id="hdr-user"></span>';
  document.body.insertBefore(bar, document.body.firstChild);
}

function paintUser() {
  const el = $('hdr-user');
  if (!el) return;
  el.innerHTML = avatarHtml(window.VK_USER_PHOTO, window.VK_USER_NAME || '?', 'md');
}

async function initPage() {
  if (document.body) injectHeader();
  else document.addEventListener('DOMContentLoaded', injectHeader);
  if (!vkInApp()) { paintUser(); return; } // вне ВК — ключ, без моста
  const bridge = await loadBridge();
  if (bridge) {
    try { await bridge.send('VKWebAppInit'); } catch (e) {}
    window.VK_APP_ID = String(vkLaunch().vk_app_id || '');
    await Promise.race([vkUserInfo(bridge), new Promise(function (r) { setTimeout(r, 4000); })]);
  }
  paintUser();
}

// ---------- JSONP-транспорт (обходит CORS) ----------
let cbCounter = 0;

function api(action, params = {}) {
  return new Promise((resolve, reject) => {
    const cb = 'pkcb' + Date.now().toString(36) + (cbCounter++);
    // в ВК каждый запрос несёт подписанные параметры запуска вместо клиентского ключа
    const extra = vkInApp() ? vkLaunch() : { key: KEY };
    const q = new URLSearchParams(Object.assign({}, params, { action: action }, extra));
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

// ключи кэша раздельные для каждого профиля ВК
function ckKey(k) { return window.VK_USER_ID ? (k + '@' + window.VK_USER_ID) : k; }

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

// Режем по центру до квадрата 256x256 и шлём POST-формой через скрытый iframe
function uploadAvatar(type, id, file, companyId, onDone) {
  const rd = new FileReader();
  rd.onload = function () {
    const img = new Image();
    img.onload = function () {
      const s = Math.min(img.width, img.height);
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
      const dataUrl = cv.toDataURL('image/jpeg', 0.85);
      const frameName = 'pkav' + Date.now().toString(36);
      const ifr = document.createElement('iframe');
      ifr.name = frameName;
      ifr.style.display = 'none';
      document.body.appendChild(ifr);
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = API_URL;
      form.target = frameName;
      // в ВК — подписанные параметры вместо ключа
      const extra = vkInApp() ? vkLaunch() : { key: KEY };
      const fields = [['action', 'setAvatar'], ['type', type], ['id', String(id)], ['dataUrl', dataUrl]];
      Object.keys(extra).forEach(function (k) { fields.push([k, extra[k]]); });
      fields.forEach(pr => {
        const inp = document.createElement('input');
        inp.type = 'hidden';
        inp.name = pr[0];
        inp.value = pr[1];
        form.appendChild(inp);
      });
      document.body.appendChild(form);
      let submitted = false;
      ifr.addEventListener('load', function () {
        if (!submitted) return;
        submitted = false;
        try { form.remove(); } catch (e) {}
        try { ifr.remove(); } catch (e) {}
        loadAvatars(companyId || '').then(function () { if (onDone) onDone(); });
      });
      submitted = true;
      form.submit();
    };
    img.src = rd.result;
  };
  rd.readAsDataURL(file);
}

// ответ из скрытого iframe: обновляем аватарку или показываем ошибку
window.addEventListener('message', function (e) {
  const d = e && e.data;
  if (!d || !d.type) return;
  if (d.error) { setMsg('Ошибка загрузки аватарки: ' + d.error, true); return; }
  if (!d.avatarOk) return;
  if (AVATARS[d.type]) AVATARS[d.type][String(d.id)] = d.url;
});
