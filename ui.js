'use strict';

/* ===== Должок! — общий интерфейс: шапка, сообщения, кэш, стили (v13) ===== */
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
    const raw = localStorage.getItem('dolzhokCache:' + key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function cacheSet(key, v) {
  try { localStorage.setItem('dolzhokCache:' + key, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
}
function cacheDel(key) {
  try { localStorage.removeItem('dolzhokCache:' + key); } catch (e) {}
}

/* ---------- Заставка «стакан»: один раз за запуск приложения ---------- */
/* Вебвью ВК ненадёжно хранит sessionStorage, поэтому флаг дублируется в
   четырёх местах, проверяются по очереди — достаточно любого:
   1) URL: внутренние страницы открываются с ?inapp=1, метка оседает
      в истории навигации и переживает свайп «назад»;
   2) localStorage: метка времени показа (окно SPLASH_WINDOW_MS);
   3) sessionStorage;
   4) window.name. */
const SPLASH_KEY = 'dolzhokSplashShown';
const SPLASH_AT_KEY = 'dolzhokSplashAt';
const SPLASH_FORCE_KEY = 'dolzhokSplashForce';
const REFRESH_KEY = 'dolzhokForceRefresh';
const SPLASH_WINDOW_MS = 15 * 60 * 1000; /* окно 15 минут */

function _lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

function urlHasInapp() {
  try { return /[?&]inapp=1/.test(location.search); } catch (e) { return false; }
}
function markUrlInapp() {
  if (urlHasInapp()) return;
  try {
    const u = location.href;
    const sep = u.indexOf('?') >= 0 ? '&' : '?';
    history.replaceState(null, '', u + sep + 'inapp=1');
  } catch (e) {}
}

function splashAlreadyShown() {
  if (urlHasInapp()) return true;
  try { if (sessionStorage.getItem(SPLASH_KEY) === '1') return true; } catch (e) {}
  try { if (String(window.name || '').indexOf('dolzhok_splash_') === 0) return true; } catch (e) {}
  const at = parseInt(_lsGet(SPLASH_AT_KEY), 10) || 0;
  return !!at && (Date.now() - at) < SPLASH_WINDOW_MS;
}
function markSplashShown() {
  _lsSet(SPLASH_AT_KEY, String(Date.now()));
  try { sessionStorage.setItem(SPLASH_KEY, '1'); } catch (e) {}
  try { window.name = 'dolzhok_splash_' + Date.now(); } catch (e) {}
  markUrlInapp();
}
window.splashAlreadyShown = splashAlreadyShown;
window.markSplashShown = markSplashShown;

/* Прятать ли загрузочный экран при старте страницы (возврат к уже
   показанной заставке). Принудительное обновление (кнопка ↻) отменяет
   «один раз»: boot остаётся видимым, стакан показывается снова. */
window.hideBootIfSplashShown = function () {
  let force = false;
  try { force = sessionStorage.getItem(SPLASH_FORCE_KEY) === '1'; } catch (e) {}
  if (!force) force = _lsGet(SPLASH_FORCE_KEY) === '1';
  if (force) {
    try { sessionStorage.removeItem(SPLASH_FORCE_KEY); } catch (e) {}
    _lsSet(SPLASH_FORCE_KEY, '0');
    return false; /* стакан показывается принудительно */
  }
  if (!splashAlreadyShown()) return false;
  const b = document.getElementById('boot');
  if (b) b.style.display = 'none';
  return true;
};

/* Свежий флаг принудительного обновления (живёт 10 секунд).
   Сначала адрес: заставка возвращает страницу с ?force=1 — надёжно всегда. */
window.isForceRefresh = function () {
  try { if (/[?&]force=1/.test(location.search)) return true; } catch (e) {}
  try {
    let t = parseInt(sessionStorage.getItem(REFRESH_KEY), 10) || 0;
    if (!t) t = parseInt(_lsGet(REFRESH_KEY), 10) || 0;
    return !!t && (Date.now() - t) < 10000;
  } catch (e) { return false; }
};

/* Внутренние ссылки помечаем ?inapp=1 в момент клика: метка оседает
   в истории, и возврат «назад» попадает на уже отмеченный адрес. */
/* Внутренние ссылки помечаем ?inapp=1 в момент клика; ссылки на заставку
   (index.html) переводим сразу на companies.html — иначе из компании
   получится заход на заставку и лишний прогресс-бар. Перехватчик работает
   на всех страницах и не отключается, если в адресе уже есть inapp=1. */
function wireInappLinks() {
  document.addEventListener('click', function (ev) {
    try {
      const t = ev.target;
      const a = t && t.closest ? t.closest('a[href]') : null;
      if (!a) return;
      let href = a.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || /^https?:/i.test(href)) return;
      if (href.indexOf('.html') < 0) return;
      /* возврат на главный список в обход заставки (кроме обновления ?force=1) */
      if (/index\.html/i.test(href) && href.indexOf('force=1') < 0) {
        href = href.replace(/index\.html/i, 'companies.html');
      }
      if (href.indexOf('inapp=1') < 0) {
        href += (href.indexOf('?') >= 0 ? '&' : '?') + 'inapp=1';
        a.setAttribute('href', href);
      }
    } catch (e) {}
  }, true);
}
/* ---------- Раскрывашки: значения по умолчанию ---------- */
/* company.html: раскрыт «Встречи», закрыты «Участники» и «Семьи».
   event.html: раскрыт «Расчёт», остальные закрыты. Применяется один раз
   за загрузку страницы; то, что пользователь развернул потом, не трогаем. */
let __blocksApplied = false;
function applyBlockDefaults() {
  if (__blocksApplied) return;
  try {
    const page = String(location.pathname).toLowerCase();
    let want = null;
    if (page.indexOf('event') >= 0) want = 'расчет';
    else if (page.indexOf('company') >= 0) want = 'встречи';
    else return;
    const secs = document.querySelectorAll('details.sec');
    if (!secs.length) return;
    for (let i = 0; i < secs.length; i++) {
      const sum = secs[i].querySelector('summary');
      const txt = sum ? String(sum.textContent || '').toLowerCase().replace(/ё/g, 'е') : '';
      secs[i].open = txt.indexOf(want) >= 0;
    }
    __blocksApplied = true;
  } catch (e) {}
}

/* Диагностика: ошибка скрипта или сети видна прямо на странице —
   в вебвью ВК консоль открыть непросто. */
window.addEventListener('error', function (ev) {
  try { setMsg('Ошибка скрипта: ' + ((ev && ev.message) || ''), true); } catch (e) {}
});
window.addEventListener('unhandledrejection', function (ev) {
  try {
    const r = ev && ev.reason;
    setMsg('Ошибка сети: ' + ((r && r.message) || r || ''), true);
  } catch (e) {}
});

/* ---------- 3. Шапка «Должок! ☝️» ---------- */
function initialsFor(name) {
  const s = (name === undefined || name === null) ? '' : String(name);
  const n = s.trim();
  return n ? n.charAt(0).toUpperCase() : '?';
}
function meAvatarHtml() {
  const p = window.VK_PROFILE;
  if (p && p.photo) {
    const src = (typeof normVkPhoto === 'function') ? normVkPhoto(p.photo) : p.photo;
    return '<img class="me-photo" src="' + esc(src) + '" alt="" onerror="window.__mePhotoFail && window.__mePhotoFail(this)">';
  }
  return '<span class="av-letter">' + esc(initialsFor(p && p.name)) + '</span>';
}
/* Ошибка загрузки фото в шапке. Хук из photos.js на этой же ошибке
   перезапрашивает картинку в рабочем виде — не сносим её раньше времени:
   инициалы ставим только если починить не удалось (вторая ошибка). */
window.__mePhotoFail = function (img) {
  const box = img && img.parentNode;
  if (!box) return;
  function dropToLetter() {
    const sp = document.createElement('span');
    sp.className = 'av-letter';
    sp.textContent = initialsFor(window.VK_PROFILE && window.VK_PROFILE.name);
    img.remove();
    box.appendChild(sp);
  }
  const ds = img.dataset;
  if (ds && ds.vkRetry) {
    if (ds.vkDone) { dropToLetter(); return; }
    ds.vkDone = '1';
    return;
  }
  dropToLetter();
};

/* Кнопка ↻ в шапке: показывает стакан и перезагружает страницу —
   данные тянутся с сервера заново, минуя свежий кэш. */
function forceRefresh() {
  try { sessionStorage.setItem(SPLASH_FORCE_KEY, '1'); } catch (e) {}
  _lsSet(SPLASH_FORCE_KEY, '1');
  try { sessionStorage.setItem(REFRESH_KEY, String(Date.now())); } catch (e) {}
  _lsSet(REFRESH_KEY, String(Date.now()));
  /* путь на страницу-заставку: она покажет стакан и вернёт нас на текущий
     экран с ?force=1 — принудительное обновление идёт через адрес,
     а не через хранилища */
  const back = (location.pathname.split('/').pop() || 'companies.html') + String(location.search || '');
  location.href = './index.html?force=1&back=' + encodeURIComponent(back);
}

function buildHeader() {
  if (document.querySelector('.app-header')) return;
  const h = document.createElement('div');
  h.className = 'app-header';
  h.innerHTML =
    '<button class="app-refresh" type="button" title="Обновить">\u21bb</button>' +
    '<span class="app-title">Должок! ☝️</span>' +
    '<span class="app-avatar" id="vk-me">' + meAvatarHtml() + '</span>';
  document.body.insertBefore(h, document.body.firstChild);
  const rf = h.querySelector('.app-refresh');
  if (rf) rf.addEventListener('click', forceRefresh);
  updateHeaderAvatar();
}
function updateHeaderAvatar() {
  const el = document.getElementById('vk-me');
  if (el) el.innerHTML = meAvatarHtml();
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
    '.app-refresh{background:none;border:0;cursor:pointer;color:#2c3a2f;font-size:22px;line-height:1;',
      'width:34px;height:34px;border-radius:50%;padding:0;flex:0 0 auto;box-shadow:none;}',
    '.app-refresh:hover{background:#edf4e8;transform:none;box-shadow:none;}',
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
    '.snow-btn:hover::after{opacity:1;}',
    '.hrow{flex-wrap:wrap;align-items:center;}',
    '.hrow h2{min-width:0;flex:1 1 auto;overflow-wrap:anywhere;word-break:break-word;}',
    '.hactions{flex:0 0 auto;margin-left:auto;}',
    '.ev-menu-wrap{position:relative;display:inline-flex;}',
    '.ev-menu{position:absolute;top:calc(100% + 6px);right:0;background:#fff;',
      'border:1px solid #dfe8d8;border-radius:12px;box-shadow:0 6px 18px rgba(58,92,63,.18);',
      'padding:6px;display:flex;flex-direction:column;gap:2px;min-width:200px;z-index:70;}',
    '.ev-menu-item{display:flex;align-items:center;gap:8px;text-align:left;background:none;',
      'border:0;border-radius:8px;padding:10px 12px;font:inherit;font-size:15px;cursor:pointer;color:#2c3a2f;}',
    '.ev-menu-item:hover{background:#edf4e8;}',
    '.ev-menu-item.danger{color:#a04b3c;}',
    '.ev-menu-item.danger:hover{background:#f9ece9;}',
    '.ev-menu-item.snow-green{color:#3f7a4f;font-weight:600;}',
    '.ev-menu[hidden]{display:none !important;}',
    /* двухстрочная строка участника: имя сверху, семья снизу */
    '.row-title{min-width:0;}',
    '.p-row{align-items:center;}',
    '.p-row .icon-btn{flex:0 0 auto;}',
    '.p-info{display:flex;align-items:center;gap:8px;min-width:0;flex:1;}',
    '.p-cols{display:flex;flex-direction:column;min-width:0;flex:1;line-height:1.25;gap:1px;}',
    '.p-name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.p-fam{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;color:#7a8a7c;min-height:1.1em;}',

    /* пилюли для кнопок шапки: тот же градиент, что у названия */
    '.app-header .app-refresh{color:#fff;font-size:15px;line-height:1;width:auto;min-width:34px;',
      'height:34px;padding:4px 12px;border-radius:17px;',
      'background:linear-gradient(135deg,#5a9e6f,#7a9a6d);box-shadow:0 2px 6px rgba(58,110,70,.25);}',
    '.app-header .app-refresh:hover{background:linear-gradient(135deg,#5a9e6f,#7a9a6d);',
      'box-shadow:0 3px 8px rgba(58,110,70,.3);transform:none;}',
    '.app-header .help-btn{color:#fff;font-size:15px;line-height:1;width:auto;min-width:34px;',
      'height:34px;padding:4px 12px;border:0;border-radius:17px;cursor:pointer;flex:0 0 auto;',
      'background:linear-gradient(135deg,#5a9e6f,#7a9a6d);box-shadow:0 2px 6px rgba(58,110,70,.25);}',
    '.app-header .help-btn:hover{box-shadow:0 3px 8px rgba(58,110,70,.3);}'
  ].join('\n');
  document.head.appendChild(st);
}

/* Свежесть кэша: перезагрузка страницы не ходит в сеть,
   если данные в кэше моложе минуты. Используется в event.js (reload).
   При принудительном обновлении (кнопка ↻) isForceRefresh()
   позволяет страницам проигнорировать эту проверку. */
function isFresh(entry) {
  return !!(entry && entry.t && (Date.now() - entry.t) >= 0 && (Date.now() - entry.t) < 60000);
}
window.isFresh = isFresh;

/* ---------- 8. Старт страницы ---------- */
async function initPage() {
  injectStyles();
  buildHeader();
  wireInappLinks();
  applyBlockDefaults();
  fetchProfile(); // имя и фото приходят фоном, но страницы умеют дожидаться (whenProfileReady)
  /* раскрышки могут появиться позже (страница дорисовывается) — дотягиваемся */
  window.addEventListener('load', function () { applyBlockDefaults(); });
  setTimeout(applyBlockDefaults, 1500);
}

window.esc = esc;
window.setLoading = setLoading;
window.setMsg = setMsg;
window.cacheGet = cacheGet;
window.cacheSet = cacheSet;
window.cacheDel = cacheDel;
window.initialsFor = initialsFor;
window.updateHeaderAvatar = updateHeaderAvatar;
window.initPage = initPage;
window.applyBlockDefaults = applyBlockDefaults;
console.log('dolzhok ui v19: загружен — перехват активен всегда');
