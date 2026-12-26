/* dolzhok cache.js v5 — заставка-стакан, кэш ответов api. Плашка «Обновляю…» убрана. */
(function () {
  'use strict';

  var VERSION = 'cache.js v5';
  var TTL = 5 * 60 * 1000;          /* 5 минут */
  var USER_KEY = 'dolzhok:cache:user';
  var SPLASH_FLAG = 'dolzhok:splash:shown';

  /* ---------- хранилище: localStorage -> sessionStorage -> память вкладки ---------- */
  var mem = {};
  var store = (function () {
    try { localStorage.setItem('dolzhok:probe', '1'); localStorage.removeItem('dolzhok:probe'); return localStorage; } catch (e) {}
    try { sessionStorage.setItem('dolzhok:probe', '1'); sessionStorage.removeItem('dolzhok:probe'); return sessionStorage; } catch (e) {}
    return null;
  })();

  function uid() {
    try { return store ? (store.getItem(USER_KEY) || '') : ''; } catch (e) { return ''; }
  }
  function fkey(k) { return 'dolzhok:' + (uid() || 'anon') + ':' + k; }

  function readRaw(k) {
    try {
      if (store) {
        var s = store.getItem(fkey(k));
        return s ? JSON.parse(s) : null;
      }
    } catch (e) {}
    return mem[fkey(k)] || null;
  }
  function cacheSet(k, v) {
    var rec = { v: v, t: Date.now() };
    try { if (store) { store.setItem(fkey(k), JSON.stringify(rec)); return; } } catch (e) {}
    mem[fkey(k)] = rec;
  }
  function cacheGet(k) { var r = readRaw(k); return r ? r.v : null; }
  function cacheIsFresh(k) { var r = readRaw(k); return !!(r && Date.now() - r.t < TTL); }
  function cacheDel(k) {
    try { if (store) store.removeItem(fkey(k)); } catch (e) {}
    delete mem[fkey(k)];
  }

  window.Cache = { store: { get: cacheGet, set: cacheSet, peek: cacheGet, fresh: cacheIsFresh, remove: cacheDel }, TTL: TTL };
  window.cacheGet = cacheGet;
  window.cacheSet = cacheSet;
  window.cacheDel = cacheDel;
  window.cacheIsFresh = cacheIsFresh;

  /* ---------- заставка: стакан сока ---------- */
  var sp = null, spFill = null, spLabel = null, spPct = null, spErr = null;
  var target = 0, shownPct = 0, splashOn = false, finished = false;
  var pending = 0, shakeTimer = null;

  function allowSplash() {
    try { return !sessionStorage.getItem(SPLASH_FLAG); } catch (e) { return false; }
  }
  function markSplash() {
    try { sessionStorage.setItem(SPLASH_FLAG, '1'); } catch (e) {}
  }

  function buildSplash() {
    var d = document.createElement('div');
    d.id = 'dolzhok-splash';
    d.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:9999;background:#f4f7f4;' +
      'display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:Arial,Helvetica,sans-serif;';
    d.innerHTML =
      '<div class="dz-glass" style="position:relative;width:96px;height:140px;border:6px solid #7fae7f;' +
        'border-top-width:10px;border-radius:10px 10px 26px 26px;overflow:hidden;background:#fff;">' +
        '<div class="dz-juice" style="position:absolute;left:0;right:0;bottom:0;height:100%;' +
          'background:linear-gradient(#ffcf5e,#f6a623);transition:height .7s ease;"></div>' +
        '<div class="dz-bubbles" style="position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;"></div>' +
      '</div>' +
      '<div class="dz-label" style="margin-top:18px;color:#3c5a3c;font-size:15px;">Загружаю…</div>' +
      '<div class="dz-pct" style="margin-top:6px;color:#7fae7f;font-size:13px;font-weight:bold;">0%</div>' +
      '<div class="dz-err" style="display:none;margin-top:16px;text-align:center;color:#a33;font-size:14px;max-width:260px;"></div>';
    document.body.appendChild(d);
    sp = d;
    spFill = d.querySelector('.dz-juice');
    spLabel = d.querySelector('.dz-label');
    spPct = d.querySelector('.dz-pct');
    spErr = d.querySelector('.dz-err');
    var bub = d.querySelector('.dz-bubbles');
    for (var i = 0; i < 6; i++) {
      var b = document.createElement('i');
      b.style.cssText = 'position:absolute;bottom:-8px;width:6px;height:6px;border-radius:50%;' +
        'background:rgba(255,255,255,.75);left:' + (8 + i * 14) + 'px;animation:dz-rise 2.' + (4 + i) + 's linear infinite;';
      bub.appendChild(b);
    }
    var st = document.createElement('style');
    st.textContent =
      '@keyframes dz-rise{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(-120px);opacity:0}}' +
      '@keyframes dz-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-2px)}75%{transform:translateX(2px)}}' +
      '#dolzhok-splash.dz-wait .dz-glass{animation:dz-shake .35s linear infinite;}' +
      '#dolzhok-splash.dz-out{opacity:0;transition:opacity .45s ease;}';
    document.head.appendChild(st);
  }

  function renderSplash() {
    if (!spFill) return;
    spFill.style.height = Math.max(0, 100 - shownPct) + '%';
    spPct.textContent = shownPct + '%';
  }
  function setLabel(t) { if (spLabel && splashOn) spLabel.textContent = t; }

  function glide() {
    var iv = setInterval(function () {
      if (shownPct < target) {
        shownPct = Math.min(target, shownPct + 2);
        renderSplash();
      } else { clearInterval(iv); }
    }, 30);
  }

  function finish() {
    if (finished || !splashOn) return;
    finished = true;
    target = 100;
    setLabel('Готово');
    var iv = setInterval(function () {
      shownPct = Math.min(100, shownPct + 5);
      renderSplash();
      if (shownPct >= 100) {
        clearInterval(iv);
        if (sp) {
          sp.classList.add('dz-out');
          setTimeout(function () { if (sp && sp.parentNode) sp.parentNode.removeChild(sp); sp = null; }, 500);
        }
      }
    }, 40);
  }

  function fail(msg) {
    if (!splashOn || finished) return;
    finished = true;
    if (sp) {
      sp.classList.remove('dz-wait');
      spErr.style.display = 'block';
      spErr.appendChild(document.createTextNode('Не удалось загрузить данные' + (msg ? ': ' + msg : '') + '.'));
      var br = document.createElement('br');
      var btn = document.createElement('button');
      btn.textContent = 'Повторить';
      btn.style.cssText = 'margin-top:12px;padding:10px 22px;border:0;border-radius:10px;background:#7fae7f;color:#fff;font-size:15px;cursor:pointer;';
      btn.onclick = function () { location.reload(); };
      spErr.appendChild(br);
      spErr.appendChild(btn);
    }
  }

  function watchMain() {
    var iv = setInterval(function () {
      var m = document.getElementById('main');
      if (m && m.offsetParent !== null && pending === 0) { clearInterval(iv); finish(); }
    }, 200);
    setTimeout(function () { clearInterval(iv); if (!finished) finish(); }, 20000);
  }

  function showSplash() {
    splashOn = true;
    markSplash();
    buildSplash();
    renderSplash();
    watchMain();
  }

  function pendStart() {
    pending++;
    if (splashOn && !finished) {
      clearTimeout(shakeTimer);
      shakeTimer = setTimeout(function () {
        if (pending > 0 && sp) sp.classList.add('dz-wait');
      }, 3000);
    }
  }
  function pendEnd(ok, err) {
    pending = Math.max(0, pending - 1);
    if (pending === 0 && sp) sp.classList.remove('dz-wait');
    if (!ok && splashOn && !finished) {
      fail((err && (err.error_msg || err.message)) || '');
    }
  }

  /* ---------- обёртка над api: READ-ответы в кэш, прогресс на заставке ---------- */
  function isRead(action) {
    return !/(create|add|del|save|update|set|send|join|leave|remove|pay|mark|check)/i.test(action);
  }
  function labelFor(action) {
    if (/compan/i.test(action)) return 'Загружаю компании…';
    if (/member|user|participant|family/i.test(action)) return 'Загружаю участников…';
    if (/event|meet/i.test(action)) return 'Загружаю встречи…';
    if (/photo|avatar|img/i.test(action)) return 'Загружаю фото…';
    return 'Загружаю…';
  }
  function onSuccess(action) {
    if (!splashOn || finished) return;
    var t = target;
    if (/compan/i.test(action)) t = Math.max(t, 30);
    else if (/member|user|participant|family/i.test(action)) t = Math.max(t, 60);
    else if (/event|meet/i.test(action)) t = Math.max(t, 85);
    else if (/photo|avatar|img/i.test(action)) t = Math.max(t, 95);
    else t = Math.min(90, t + 12);
    target = t;
    setLabel(labelFor(action));
    glide();
  }

  var rawApi = window.api;
  window.api = function (action, params, onOk, onErr) {
    pendStart();
    if (typeof onOk === 'function') {
      return rawApi.call(this, action, params, function (data) {
        if (isRead(action)) cacheSet('last:' + action, data);
        pendEnd(true);
        onSuccess(action);
        if (onOk) onOk(data);
      }, function (err) {
        pendEnd(false, err);
        if (onErr) onErr(err);
      });
    }
    var res = rawApi.call(this, action, params);
    if (res && typeof res.then === 'function') {
      return res.then(function (data) {
        if (isRead(action)) cacheSet('last:' + action, data);
        pendEnd(true);
        onSuccess(action);
        return data;
      }, function (err) {
        pendEnd(false, err);
        throw err;
      });
    }
    pendEnd(true);
    return res;
  };

  try { console.log('dolzhok: ' + VERSION + ' — активен'); } catch (e) {}
  if (allowSplash()) showSplash();
})();
