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

// ---------- Параметры запуска ВК ----------
// ВК дописывает vk_*-параметры и подпись (sign) к адресу приложения.
// Они могут оказаться и в query (?...), и в hash (#...) — собираем из всего адреса.
function vkParseLP() {
  const out = {};
  const href = String(window.location.href || '');
  const re = /(?:^|[?&#])(vk_[a-z_]+|sign)=([^&#]*)/g;
  let m;
  while ((m = re.exec(href)) !== null) {
    try { out[m[1]] = decodeURIComponent(m[2].replace(/\+/g, ' ')); }
    catch (e) { out[m[1]] = m[2]; }
  }
  return out;
}
const VK_LP = vkParseLP();
window.VK_LP = VK_LP;
window.VK_USER_ID = String(VK_LP.vk_user_id || '');
window.VK_IN_VK = !!(VK_LP.vk_app_id || VK_LP.sign || VK_LP.vk_user_id);
window.VK_USER_NAME = '';
window.VK_USER_PHOTO = '';

// ---------- JSONP-транспорт (обходит CORS) ----------
let cbCounter = 0;

function api(action, params = {}) {
  return new Promise((resolve, reject) => {
    const cb = 'pkcb' + Date.now().toString(36) + (cbCounter++);
    // каждый запрос несёт vk_*-параметры и подпись; ключ остаётся для запуска вне ВК
    const q = new URLSearchParams(Object.assign({ key: KEY, action: action }, VK_LP, params));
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

// ---------- Мост ВК и определение профиля ----------
function vkWait(ms) { return new Promise(r => setTimeout(r, ms)); }

function loadScriptOnce(src) {
  return new Promise(resolve => {
    const s = document.createElement('script');
    let done = false;
    const fin = ok => { if (!done) { done = true; resolve(ok); } };
    s.onload = () => fin(true);
    s.onerror = () => fin(false);
    s.src = src;
    document.head.appendChild(s);
    setTimeout(() => fin(false), 6000);
  });
}

async function loadBridge() {
  if (window.vkBridge) return true;
  const srcs = [
    'https://unpkg.com/@vkontakte/vk-bridge/dist/browser.min.js',
    'https://cdn.jsdelivr.net/npm/@vkontakte/vk-bridge/dist/browser.min.js'
  ];
  for (let i = 0; i < srcs.length; i++) {
    await loadScriptOnce(srcs[i]);
    if (window.vkBridge) return true;
  }
  return false;
}

async function vkIdentify() {
  if (!window.VK_IN_VK) return;
  const ok = await loadBridge();
  if (!ok || !window.vkBridge) return;
  try { await Promise.race([window.vkBridge.send('VKWebAppInit'), vkWait(3000)]); } catch (e) {}
  // если параметров в адресе не оказалось — спрашиваем их через мост
  if (!window.VK_USER_ID) {
    try {
      const lp = await Promise.race([window.vkBridge.send('VKWebAppGetLaunchParams'), vkWait(3000)]);
      if (lp) {
        Object.keys(lp).forEach(k => { if (k === 'sign' || k.indexOf('vk_') === 0) VK_LP[k] = lp[k]; });
        if (lp.vk_user_id) window.VK_USER_ID = String(lp.vk_user_id);
      }
    } catch (e) {}
  }
  // имя и фото профиля — через мост, без всяких разрешений
  try {
    const u = await Promise.race([window.vkBridge.send('VKWebAppGetUserInfo'), vkWait(4000)]);
    if (u) {
      if (!window.VK_USER_ID) window.VK_USER_ID = String(u.id || '');
      window.VK_USER_NAME = [u.first_name, u.last_name].filter(Boolean).join(' ');
      window.VK_USER_PHOTO = u.photo_200 || u.photo_100 || '';
    }
  } catch (e) {}
}

// ---------- Шапка «Должок! ☝️» ----------
(function vkStyles() {
  const st = document.createElement('style');
  st.textContent = [
    '#vk-topbar{display:flex;align-items:center;gap:8px;margin:-12px -12px 12px;padding:8px 12px;}',
    '.vk-back{flex:0 0 auto;font-size:22px;line-height:1;color:#3f6a4c;text-decoration:none;padding:2px 10px 8px;}',
    '.vk-titleband{flex:1 1 auto;display:flex;align-items:center;justify-content:center;background:#7a9a6d;border-radius:12px;padding:9px 14px;box-shadow:0 2px 6px rgba(58,92,63,.2);}',
    '.vk-title{color:#fff;font-weight:700;font-size:18px;white-space:nowrap;letter-spacing:.3px;}',
    '#vk-me{flex:0 0 auto;margin-left:auto;}',
    '#vk-me .avatar{box-shadow:0 0 0 2px #fffdf6,0 1px 3px rgba(58,92,63,.2);}',
    '.back{display:none !important;}',
    '.snow-btn{background:#4a90d9;color:#fff;font-size:17px;padding:6px 13px;border-radius:10px;box-shadow:0 2px 5px rgba(52,94,140,.25);}',
    '.snow-btn:hover{background:#3f83c9;}',
    '.snow-btn.snow-green{background:#3f8a52;}',
    '.snow-btn.snow-green:hover{background:#377947;}'
  ].join('\n');
  document.head.appendChild(st);
})();

function renderHeader() {
  let bar = $('vk-topbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'vk-topbar';
    document.body.insertBefore(bar, document.body.firstChild);
  }
  const isIndex = !/(company|event)\.html$/.test(String(location.pathname));
  const back = isIndex ? '' : '<a class="vk-back" href="javascript:history.back()" aria-label="Назад">&#8592;</a>';
  const photo = window.VK_USER_PHOTO || '';
  const nm = window.VK_USER_NAME || '?';
  bar.innerHTML = back +
    '<span class="vk-titleband"><span class="vk-title">Должок! ☝️</span></span>' +
    '<span id="vk-me">' + avatarHtml(photo, nm, 'md') + '</span>';
}

// ---------- Инициализация ----------
window.VK_READY = (async function () {
  try { renderHeader(); } catch (e) {}
  await vkIdentify();
  try { renderHeader(); } catch (e) {} // перерисовать с фото, если оно пришло
  document.dispatchEvent(new Event('vk-ready'));
  return true;
})();
function initPage() { return window.VK_READY; }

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
      [['key', KEY], ['action', 'setAvatar'], ['type', type], ['id', String(id)], ['dataUrl', dataUrl]]
        .concat(Object.keys(VK_LP).map(k => [k, VK_LP[k]]))
        .forEach(pr => {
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
