'use strict';

/* ===== Должок! — интеграция с таблицей (Google Apps Script) ===== */
const API_URL = 'https://script.google.com/macros/s/AKfycbyecXZ0Ju21AVyPMb5ldX_XbeKULK1S_KdLopKokDYHIQHygOtbBYaZIZIzs_Q6jI0ETQ/exec';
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

/* POST с картинкой через скрытый iframe.
   ВАЖНО: ответ Apps Script приходит внутри его вложенной обёртки, поэтому
   postMessage из ответа до нашей страницы чаще всего НЕ доходит вовсе.
   Поэтому результат здесь «неизвестен», а не ошибка: подтверждение
   сохранения вызывающий код проверяет отдельно (см. avatars.js). */
function postViaIframe(params) {
  return new Promise(function (resolve) {
    const fid = 'dolzhokF' + (++cbSeq);
    const fr = document.createElement('iframe');
    fr.name = fid;
    fr.style.display = 'none';
    fr.setAttribute('aria-hidden', 'true');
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
    function finish(msg) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      setTimeout(function () { if (fr.parentNode) fr.remove(); }, 500);
      /* msg = null — ответ не прочитан, но запрос мог пройти: пусть проверит */
      resolve(msg || null);
    }
    function onMsg(ev) {
      if (done) return;
      let d = ev && ev.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e2) { d = null; } }
      if (!d || typeof d !== 'object' || Array.isArray(d)) return;
      finish(d);
    }
    window.addEventListener('message', onMsg);
    /* если бы postMessage доходил — он приходит сразу после загрузки ответа;
       даём ему секунду на всякий случай, потом считаем результат неизвестным */
    fr.onload = function () { setTimeout(function () { finish(null); }, 1000); };
    const timer = setTimeout(function () { finish(null); }, 30000);
    document.body.appendChild(form);
    form.submit();
  });
}

window.api = api;
