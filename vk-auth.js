'use strict';

/* ===== Должок! — интеграция с ВК: запуск, профиль, мост, гейт авторизации, v3 =====
   v3: единые ворота авторизации. Профиль запрашивается при старте (с одним
   автоматическим ретраем), сохраняется в sessionStorage и становится
   «пропуском» для всех страниц: api-запросы в core.js не уходят, пока профиль
   не подтверждён. Нет профиля — экран «Не удалось подтвердить вход» с кнопкой
   «Повторить». Браезерный вход без vk_user_id (запасной ключ) гейтом не
   блокируется. */
const LS_LAUNCH = 'dolzhokVkLaunch';
const LS_PROFILE = 'dolzhokVkProfile';
const AUTH_GATE_TIMEOUT = 8000; /* сколько ждём профиль перед экраном отказа */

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

/* ожидание профиля с таймаутом: возвращает профиль или null */
window.whenUserReady = function (timeoutMs) {
  const t = timeoutMs || AUTH_GATE_TIMEOUT;
  return new Promise(function (resolve) {
    let done = false;
    const timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, t);
    window.whenProfileReady.then(function (p) {
      if (!done) { done = true; clearTimeout(timer); resolve(p || null); }
    });
  });
};

/* экран «Не удалось подтвердить вход» — показывается вместо данных */
window.showAuthFail = function () {
  if (document.getElementById('dolzhokAuthGate')) return;
  console.warn('dolzhok: авторизация не подтверждена — данные не загружаются');
  const d = document.createElement('div');
  d.id = 'dolzhokAuthGate';
  d.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:#f2f5ef;' +
    'z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'gap:14px;padding:24px;text-align:center;';
  const t = document.createElement('div');
  t.textContent = 'Не удалось подтвердить вход';
  t.style.cssText = 'font-size:20px;font-weight:600;color:#2b3a2e;';
  const s = document.createElement('div');
  s.textContent = 'Проверьте соединение и попробуйте снова.';
  s.style.cssText = 'color:#5b6b5e;font-size:14px;';
  const b = document.createElement('button');
  b.textContent = 'Повторить';
  b.style.cssText = 'padding:12px 28px;border:none;border-radius:12px;background:#4a7c59;' +
    'color:#fff;font-size:16px;font-weight:600;';
  b.onclick = function () { location.reload(); };
  d.appendChild(t); d.appendChild(s); d.appendChild(b);
  document.body.appendChild(d);
};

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
  if (typeof updateHeaderAvatar === 'function') updateHeaderAvatar();
}

function fetchProfile() {
  if (!window.VK_USER_ID) {
    console.log('dolzhok auth: vk_user_id не найден — вход по запасному ключу');
    window.__profileReady(window.VK_PROFILE);
    return;
  }
  attempt(0);

  /* v3: одна автоматическая повторная попытка — лечит гонку холодного
     старта, когда мост ещё не готов и запрос уходит в пустоту */
  function attempt(n) {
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
      /* если профиль есть, но без фото — пробуем ещё раз */
      if ((!window.VK_PROFILE || !window.VK_PROFILE.photo) && n < 1) {
        setTimeout(function () { attempt(n + 1); }, 1500);
        return;
      }
      finish();
    }).catch(function () {
      if (n < 1) { setTimeout(function () { attempt(n + 1); }, 1500); return; }
      finish();
    });
  }

  function finish() {
    const p = window.VK_PROFILE || null;
    if (p) {
      console.log('dolzhok auth: пользователь ' + p.id + ' (' + p.name + '), фото ' +
        (p.photo ? 'получено' : 'не получено') + ' — гейт открыт');
    } else {
      console.warn('dolzhok auth: профиль не получен — гейт закрыт');
    }
    window.__profileReady(p); /* гарантированно снимаем ожидание */
  }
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

window.bridgeSend = bridgeSend;
window.fetchProfile = fetchProfile;
console.log('dolzhok: vk-auth v3 — гейт авторизации, ретрай фото');
