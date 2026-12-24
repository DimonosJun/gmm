/* ============================================================
   Посиделки — общий слой: мост ВК, профиль, аватарки.
   v27 — нормализация фото профиля:
     1) убираем подписной параметр u= (он ломает часть ссылок);
     2) ставим cs=50x50 — мелкий вариант существует всегда,
        крупные (100x100, 200x200) у части фото отсутствуют (404).
   Здесь же всё из v25/v26: профиль запрашивается при каждой
   загрузке, whenProfileReady, самопочинка repairMe.
   ============================================================ */

(function () {
  'use strict';

  window.VK_PROFILE    = window.VK_PROFILE    || null;
  window.VK_USER_ID    = window.VK_USER_ID    || '';
  window.VK_USER_NAME  = window.VK_USER_NAME  || '';
  window.VK_USER_PHOTO = window.VK_USER_PHOTO || '';

  /* ---------- нормализация ссылок на фото ВК ---------- */
  function normVkPhoto(url) {
    if (!url) return '';
    var s = String(url);
    if (s.indexOf('data:') === 0) return s;      /* кастомные не трогаем */
    s = s.replace(/([?&])u=[^&]*&?/, '$1');      /* подпись умирает — убираем */
    if (/cs=/.test(s)) s = s.replace(/cs=[^&]*/, 'cs=50x50');
    else s += (s.indexOf('?') < 0 ? '?' : '&') + 'cs=50x50';
    return s.replace(/[?&]+$/, '');
  }
  window.normVkPhoto = normVkPhoto;

  /* ---------- обещание готовности профиля ---------- */
  var _waiters = [];
  window.whenProfileReady = function () {
    return new Promise(function (resolve) {
      if (window.VK_PROFILE) resolve(window.VK_PROFILE);
      else _waiters.push(resolve);
    });
  };

  function releaseWaiters() {
    var list = _waiters; _waiters = [];
    list.forEach(function (res) { res(window.VK_PROFILE); });
  }

  /* ---------- профиль ---------- */
  function setProfile(p) {
    if (!p) return;
    window.VK_PROFILE = {
      id:    p.id || '',
      name:  [p.first_name, p.last_name].filter(Boolean).join(' ') || '',
      photo: normVkPhoto(p.photo_100 || p.photo_50 || p.photo_200 || '')
    };
    window.VK_USER_ID    = window.VK_PROFILE.id;
    window.VK_USER_NAME  = window.VK_PROFILE.name;
    window.VK_USER_PHOTO = window.VK_PROFILE.photo;

    try {
      sessionStorage.setItem('vk_profile', JSON.stringify({
        id: window.VK_USER_ID, name: window.VK_USER_NAME,
        photo: window.VK_USER_PHOTO, ts: Date.now()
      }));
    } catch (e) {}

    drawMe();
    repairMe();
    releaseWaiters();
  }

  function fetchProfile() {
    /* кэш — только как заглушка до ответа моста, не как замена запроса */
    try {
      var c = JSON.parse(sessionStorage.getItem('vk_profile') || 'null');
      if (c && c.name) {
        window.VK_USER_NAME  = c.name;
        window.VK_USER_PHOTO = normVkPhoto(c.photo || '');
        drawMe();
      }
    } catch (e) {}

    if (window.vkBridge && window.VKBridge && typeof VKBridge.send === 'function') {
      VKBridge.send('VKWebAppGetUserInfo', {})
        .then(setProfile)
        .catch(function (e) { console.log('профиль недоступен:', e && e.message); });
    } else {
      setTimeout(fetchProfile, 300); /* мост ещё не загрузился — повторить */
    }
  }

  /* ---------- аватарка в шапке ---------- */
  function drawMe() {
    var box = document.getElementById('vk-me');
    if (!box) return;
    box.innerHTML = '';
    if (window.VK_USER_PHOTO) {
      var img = document.createElement('img');
      img.alt = window.VK_USER_NAME || 'Я';
      img.onerror = function () {
        box.innerHTML = '';
        box.textContent = (window.VK_USER_NAME || '?').trim().charAt(0).toUpperCase();
      };
      img.src = window.VK_USER_PHOTO;
      box.appendChild(img);
    } else {
      box.textContent = (window.VK_USER_NAME || '?').trim().charAt(0).toUpperCase();
    }
  }

  /* ---------- самопочинка записи владельца в таблице ---------- */
  var _repairSent = false;
  function repairMe() {
    if (_repairSent || !window.VK_USER_NAME || !window.VK_USER_PHOTO) return;
    _repairSent = true;
    callServer('repairMe', {
      vkId:    window.VK_USER_ID,
      vkName:  window.VK_USER_NAME,
      vkPhoto: window.VK_USER_PHOTO
    }).catch(function () {});
  }

  /* ---------- сервер ---------- */
  function callServer(action, params) {
    var url = window.GAS_API || (window.APP_CFG && window.APP_CFG.api) || '';
    if (!url) return Promise.reject(new Error('нет адреса API'));
    var q = Object.keys(params || {}).map(function (k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
    }).join('&');
    return fetch(url + '?action=' + encodeURIComponent(action) + '&' + q)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        return (d && d.avatars) ? d : (d && d.data ? d.data : d);
      });
  }
  window.callServer = callServer;

  /* ---------- аватарки ---------- */
  window.avStore = window.avStore || { company: {}, participant: {} };

  var _avInFlight = {};
  window.loadAvatars = function (companyId) {
    var key = companyId || 'all';
    if (_avInFlight[key]) return _avInFlight[key];
    _avInFlight[key] = callServer('getAvatars', { companyId: companyId || '' })
      .then(function (d) {
        var payload = (d && d.avatars) ? d.avatars : (d || {});
        if (payload.participant) {
          for (var k in payload.participant) window.avStore.participant[k] = payload.participant[k];
        }
        if (payload.company) {
          for (var c in payload.company) window.avStore.company[c] = payload.company[c];
        }
        _avInFlight[key] = null;
        document.dispatchEvent(new CustomEvent('avatars-loaded'));
        return payload;
      })
      .catch(function () { _avInFlight[key] = null; });
    return _avInFlight[key];
  };

  window.avFor = function (type, id) {
    var store = window.avStore[type] || {};
    return store[id] || '';
  };

  /* ---------- запуск ---------- */
  function init() { fetchProfile(); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
