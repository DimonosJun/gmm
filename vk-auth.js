'use strict';

/* ===== Должок! — интеграция с ВК: запуск, профиль, мост ===== */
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
  if (typeof updateHeaderAvatar === 'function') updateHeaderAvatar();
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

window.bridgeSend = bridgeSend;
window.fetchProfile = fetchProfile;
