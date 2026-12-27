'use strict';

/* ===== Посиделки — интеграция с таблицей (Google Apps Script), v10 =====
   v10: api-запросы уходят только после подтверждения профиля ВК
   (гейт из vk-auth v3). Без vk_user_id (вход из браузера по запасному
   ключу) гейт не применяется. */
const API_URL = 'https://script.google.com/macros/s/AKfycbwsC0TaRZRvp1OyE7J7hhcA0uTmxFXFn6q8E_Mb_Y2MK13bInNnvMPiTyGCk_jTRQepqw/exec';
const KEY = 'posidelki-2026-secret';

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

/* обычные команды — JSONP (GET), он здесь работает стабильно.
   v10: перед первым запросом страница обязана дождаться профиля
   (whenUserReady); если профиль не подтверждён — экран отказа и отказ. */
function api(action, params, opts) {
  params = params || {};
  if (opts && opts.dataUrl) return postUpload(Object.assign({}, params, { action: action }));

  const send = function () { return jsonp(action, params); };

  /* вход из браузера без vk_user_id — запасной путь по ключу, не блокируем */
  if (!window.VK_USER_ID) return send();
  if (window.__authConfirmed) return send();

  return window.whenUserReady(8000).then(function (p) {
    if (!p) {
      if (window.showAuthFail) window.showAuthFail();
      return Promise.reject(new Error('Авторизация не подтверждена'));
    }
    window.__authConfirmed = true;
    return send();
  });
}

function jsonp(action, params) {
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

/* POST с картинкой. Ответ Apps Script из мини-приложения ВК не читается
   (Google отдаёт его на адрес, куда iframe ВК ходить запрещён — в консоли
   это 403 на echo), поэтому результат здесь «неизвестен»: факт сохранения
   подтверждает опрос getAvatars в avatars.js.
   Отправка: сначала fetch с телом формы (не зависит от форм и iframe),
   при отказе (CSP или старый браузер) — скрытая форма в iframe. */
function postUpload(params) {
  return new Promise(function (resolve) {
    /* v9: авторизация уходит и в тело, и в адрес запроса — сервер читает
       параметры из одного места (e.parameter), так что найдёт их в любом случае */
    const auth = authParams();
    Object.keys(auth).forEach(function (k) { params[k] = auth[k]; });
    let done = false;
    function finish(d) {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMsg);
      resolve(d || { unknown: true });
    }
    /* если ответ всё же дойдёт postMessage (вне ВК это рабочий путь) */
    function onMsg(ev) {
      let d = ev && ev.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e2) { d = null; } }
      if (!d || typeof d !== 'object' || Array.isArray(d)) return;
      if (!(d.ok || d.error || d.avatarOk)) return;
      finish(d);
    }
    window.addEventListener('message', onMsg);

    /* запасной путь: скрытая форма */
    function formSend() {
      try {
        console.log('dolzhok: POST через запасную форму');
        const fid = 'dolzhokF' + (++cbSeq);
        const fr = document.createElement('iframe');
        fr.name = fid; fr.style.display = 'none'; fr.setAttribute('aria-hidden', 'true');
        document.body.appendChild(fr);
        const form = document.createElement('form');
        form.method = 'POST'; form.action = API_URL; form.target = fid; form.style.display = 'none';
        Object.keys(params).forEach(function (k) {
          const i = document.createElement('input');
          i.type = 'hidden'; i.name = k; i.value = String(params[k]);
          form.appendChild(i);
        });
        document.body.appendChild(form);
        form.submit();
        setTimeout(function () { finish(); }, 5000);
      } catch (e) { finish(); }
    }

    /* основной путь: fetch, Content-Type формируется автоматически и это
       application/x-www-form-urlencoded — сервер получит всё в e.parameter */
    let fell = false;
    try {
      const urlQ = ['action=' + encodeURIComponent(params.action || '')]
        .concat(Object.keys(auth).map(function (k) {
          return encodeURIComponent(k) + '=' + encodeURIComponent(auth[k]);
        })).join('&');
      console.log('dolzhok: POST отправлен (fetch)');
      fetch(API_URL + '?' + urlQ, { method: 'POST', mode: 'no-cors', body: new URLSearchParams(params) })
        .then(function () { finish(); })
        .catch(function () { if (!fell) { fell = true; formSend(); } });
    } catch (e) { formSend(); }

    /* общая страховка: промис в любом случае завершится */
    setTimeout(function () { finish(); }, 12000);
  });
}

window.api = api;
console.log('dolzhok: core v10 — api за гейтом авторизации');
