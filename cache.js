'use strict';

/* ===== Посиделки — кэш и заставка загрузки, v4 =====
   1) Хранилище: READ-ответы api складываются в кэш (localStorage,
      с запасными вариантами), страницы читают его напрямую через
      Cache.store — мгновенный показ, обновление в фоне.
   2) Заставка «стакан сока» — один раз за сессию вкладки: сок убывает
      по реальным ответам сервера; при ошибке — сообщение и «Повторить».
   3) Мини-индикатор «Обновляю…» живёт на ЛЮБОМ старте и виден только,
      пока в полёте есть запрос (дольше полусекунды).
*/

(function () {

  /* ===== Хранилище: localStorage → sessionStorage → память ===== */

  const CACHE_TTL = 5 * 60 * 1000; /* 5 минут */
  const CACHE_PREFIX = 'dolzhok:cache:';
  const mem = {};
  let ls = null;

  function probe(store) {
    try { store.setItem('__dz_probe', '1'); store.removeItem('__dz_probe'); return store; }
    catch (e) { return null; }
  }
  try { if (typeof localStorage !== 'undefined') ls = probe(localStorage); } catch (e) {}
  if (!ls) { try { if (typeof sessionStorage !== 'undefined') ls = probe(sessionStorage); } catch (e) {} }

  function cacheUserKey() {
    try {
      if (window.VK_SIGN_PARAMS && window.VK_SIGN_PARAMS.vk_user_id) {
        return String(window.VK_SIGN_PARAMS.vk_user_id);
      }
    } catch (e) {}
    if (window.VK_USER_ID) return String(window.VK_USER_ID);
    return 'anon';
  }

  function rawSet(k, v) {
    if (ls) { try { ls.setItem(k, JSON.stringify(v)); return; } catch (e) {} }
    mem[k] = v;
  }
  function rawGet(k) {
    if (ls) { try { const r = ls.getItem(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
    return (k in mem) ? mem[k] : null;
  }
  function rawDel(k) {
    if (ls) { try { ls.removeItem(k); } catch (e) {} }
    delete mem[k];
  }

  function fullKey(key) { return CACHE_PREFIX + cacheUserKey() + '|' + key; }

  window.Cache = {
    store: {
      /* сохранить данные под ключом (данные — без обёртки) */
      set: function (key, data) { rawSet(fullKey(key), { t: Date.now(), d: data }); },
      /* данные любой свежести — для схемы «показал из кэша, обновил в фоне» */
      peek: function (key) {
        const r = rawGet(fullKey(key));
        return r ? r.d : null;
      },
      /* данные только если запись моложе TTL */
      fresh: function (key) {
        const r = rawGet(fullKey(key));
        if (!r) return null;
        if (Date.now() - r.t > CACHE_TTL) return null;
        return r.d;
      },
      /* совместимость со старым именем */
      get: function (key) { return Cache.store.fresh(key); },
      remove: function (key) { rawDel(fullKey(key)); }
    }
  };

  /* Глобальные хелперы прежнего формата ({v, t}) — на случай, если их
     зовут другие скрипты. Страницы используют Cache.store напрямую. */
  window.cacheGet = function (key) {
    const r = rawGet(fullKey(key));
    return r ? { v: r.d, t: r.t } : null;
  };
  window.cacheSet = function (key, data) { Cache.store.set(key, data); };
  window.cacheDel = function (key) { Cache.store.remove(key); };
  window.cacheIsFresh = function (key) { return !!Cache.store.fresh(key); };

  /* ===== Заставка «стакан сока» + индикатор ===== */

  const CSS = '' +
    '#dolzhok-splash{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9999;' +
      'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'background:linear-gradient(#fdfaf4,#f3ead9);transition:opacity .45s ease;font-family:inherit}' +
    '#dolzhok-splash.dz-fade{opacity:0;pointer-events:none}' +
    '.dz-glass{position:relative;width:76px;height:106px;overflow:visible}' +
    '.dz-glass-body{position:absolute;left:0;top:14px;right:0;bottom:0;overflow:hidden;' +
      'background:rgba(255,255,255,.55);border:3px solid rgba(122,90,58,.55);' +
      'border-top:none;border-radius:6px 6px 26px 26px}' +
    '.dz-juice{position:absolute;left:0;right:0;bottom:0;height:100%;' +
      'background:linear-gradient(#ffbe55,#ff9a2e);border-top:4px solid rgba(255,255,255,.6);' +
      'transition:height .7s cubic-bezier(.4,.1,.3,1)}' +
    '.dz-bub{position:absolute;width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.55);' +
      'animation:dz-bub 2.4s linear infinite}' +
    '@keyframes dz-bub{0%{transform:translateY(0);opacity:.7}90%{opacity:0}100%{transform:translateY(-70px);opacity:0}}' +
    '.dz-straw{position:absolute;right:12px;top:-30px;width:9px;height:74px;border-radius:5px;' +
      'background:#4caf50;transform:rotate(16deg);transform-origin:bottom center}' +
    '.dz-cap{margin-top:18px;font-size:15px;color:#5a4632;min-height:20px;text-align:center;padding:0 16px}' +
    '.dz-pct{font-size:13px;color:#9a8264;margin-top:4px}' +
    '.dz-err{display:none;margin-top:16px;text-align:center;padding:0 20px}' +
    '.dz-err-txt{font-size:15px;color:#a04030;margin-bottom:10px}' +
    '.dz-err button{font-size:15px;padding:8px 22px;border-radius:10px;border:none;' +
      'background:#4caf50;color:#fff;cursor:pointer}' +
    '.dz-shake{animation:dz-shake .5s linear infinite}' +
    '@keyframes dz-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-1.5px)}75%{transform:translateX(1.5px)}}' +
    '#dolzhok-pill{position:fixed;top:10px;right:10px;z-index:9990;display:none;align-items:center;' +
      'gap:6px;background:rgba(255,255,255,.92);border:1px solid #d8c9a8;border-radius:14px;' +
      'padding:4px 10px;font-size:12px;color:#7a6543;box-shadow:0 2px 6px rgba(0,0,0,.08)}' +
    '#dolzhok-pill .dz-spin{width:10px;height:10px;border:2px solid #c9b78f;border-top-color:#4caf50;' +
      'border-radius:50%;animation:dz-rot .8s linear infinite}' +
    '@keyframes dz-rot{to{transform:rotate(360deg)}}';

  function dzMarkBooted() {
    try { if (window.sessionStorage) window.sessionStorage.setItem('dolzhok:booted', String(Date.now())); } catch (e) {}
  }
  function dzWasBooted() {
    try { return !!(window.sessionStorage && window.sessionStorage.getItem('dolzhok:booted')); } catch (e) { return false; }
  }

  const loader = {
    active: false,
    failed: false,
    done: 0,
    expected: 0,
    inflight: 0,
    flightStart: 0,
    el: null,
    juice: null,
    cap: null,
    pct: null,
    glass: null,
    pill: null,

    init: function () {
      const booted = dzWasBooted();

      /* стили и мини-индикатор нужны на ЛЮБОМ старте — раньше они
         создавались только вместе с заставкой, и на тёплом старте
         индикатор оставался голым текстом внизу страницы */
      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.appendChild(style);

      this.pill = document.createElement('div');
      this.pill.id = 'dolzhok-pill';
      this.pill.innerHTML = '<span class="dz-spin"></span>Обновляю…';
      document.body.appendChild(this.pill);

      const self = this;
      setInterval(function () { self.tick(); }, 300);

      if (booted) return; /* тёплый старт сессии — заставки нет */

      const ov = document.createElement('div');
      ov.id = 'dolzhok-splash';
      ov.innerHTML =
        '<div class="dz-glass" id="dz-glass">' +
          '<div class="dz-straw"></div>' +
          '<div class="dz-glass-body">' +
            '<div class="dz-juice" id="dz-juice">' +
              '<span class="dz-bub" style="left:22%;animation-delay:0s"></span>' +
              '<span class="dz-bub" style="left:52%;animation-delay:.9s"></span>' +
              '<span class="dz-bub" style="left:70%;animation-delay:1.6s"></span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="dz-cap" id="dz-cap">Загружаю…</div>' +
        '<div class="dz-pct" id="dz-pct">0%</div>' +
        '<div class="dz-err" id="dz-err">' +
          '<div class="dz-err-txt" id="dz-err-txt">Не удалось загрузить данные</div>' +
          '<button id="dz-retry">Повторить</button>' +
        '</div>';
      document.body.appendChild(ov);

      const boot = document.getElementById('boot');
      if (boot) boot.style.display = 'none';

      this.el = ov;
      this.juice = document.getElementById('dz-juice');
      this.cap = document.getElementById('dz-cap');
      this.pct = document.getElementById('dz-pct');
      this.glass = document.getElementById('dz-glass');
      this.active = true;

      document.getElementById('dz-retry').addEventListener('click', function () {
        location.reload();
      });
    },

    /* сок убывает: уровень = 100 - прогресс */
    setLevel: function (pct) {
      if (!this.active || this.failed) return;
      const lvl = Math.max(0, 100 - pct);
      this.juice.style.height = lvl + '%';
      this.pct.textContent = pct + '%';
    },

    recompute: function () {
      const exp = Math.max(this.expected, 1);
      const pct = Math.min(92, Math.round(this.done / exp * 92));
      this.setLevel(pct);
    },

    beginCall: function (action) {
      this.inflight++;
      if (this.inflight === 1) this.flightStart = Date.now();
      if (!this.active || this.failed) return;
      const a = String(action || '').toLowerCase();
      if (a && !this['seen_' + a]) {
        this['seen_' + a] = 1;
        this.expected++;
        this.recompute();
      }
      this.cap.textContent = this.labelFor(action);
    },

    endCall: function (ok) {
      this.inflight = Math.max(0, this.inflight - 1);
      if (this.inflight === 0) this.flightStart = 0;
      if (!this.active || this.failed) return;
      if (ok) {
        this.done++;
        this.recompute();
      }
    },

    labelFor: function (action) {
      const a = String(action || '').toLowerCase();
      if (a.indexOf('compan') >= 0) return 'Загружаю компании…';
      if (a.indexOf('member') >= 0 || a.indexOf('part') >= 0) return 'Загружаю участников…';
      if (a.indexOf('event') >= 0 || a.indexOf('meet') >= 0) return 'Загружаю встречи…';
      if (a.indexOf('fam') >= 0) return 'Загружаю семьи…';
      if (a.indexOf('avatar') >= 0 || a.indexOf('photo') >= 0) return 'Загружаю фото…';
      return 'Загружаю…';
    },

    /* экран готов — сок допит, заставка растворяется */
    finishMain: function () {
      if (!this.active || this.failed) return;
      this.setLevel(100);
      dzMarkBooted();
      const ov = this.el, self = this;
      this.active = false;
      setTimeout(function () {
        ov.classList.add('dz-fade');
        setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 500);
        self.el = null;
      }, 650);
    },

    fail: function (msg) {
      if (!this.active || this.failed) return;
      this.failed = true;
      document.getElementById('dz-err-txt').textContent =
        'Не удалось загрузить данные' + (msg ? ': ' + msg : '');
      document.getElementById('dz-err').style.display = 'block';
      this.glass.classList.remove('dz-shake');
    },

    tick: function () {
      /* вздрагивание при долгом запросе */
      if (this.active && !this.failed && this.glass) {
        const stuck = this.inflight > 0 && this.flightStart > 0 &&
          (Date.now() - this.flightStart > 4000);
        if (stuck) this.glass.classList.add('dz-shake');
        else this.glass.classList.remove('dz-shake');
      }
      /* мини-индикатор: виден, только пока висит запрос дольше полусекунды */
      if (this.pill) {
        const show = this.inflight > 0 && this.flightStart > 0 &&
          (Date.now() - this.flightStart > 500);
        this.pill.style.display = show ? 'flex' : 'none';
      }
    }
  };

  loader.init();

  /* когда #main стал видимым — загрузка считается завершённой */
  const mainEl = document.getElementById('main');
  if (mainEl && window.MutationObserver) {
    const mo = new MutationObserver(function () {
      if (mainEl.style.display !== 'none') loader.finishMain();
    });
    mo.observe(mainEl, { attributes: true, attributeFilter: ['style'] });
    if (mainEl.style.display !== 'none') loader.finishMain();
  }

  /* ===== Обёртка над api: READ-ответы — в кэш ===== */

  const origApi = window.api;
  const WRITE_RE = /(create|add|del|save|update|set|remove|edit|send|reg|join|upload)/i;
  let n = 0;

  window.api = function (action, params, opts) {
    const isUpload = !!(opts && opts.dataUrl);
    const isRead = !isUpload && !WRITE_RE.test(String(action || ''));
    loader.beginCall(action);
    return origApi.call(window, action, params, opts).then(
      function (d) {
        if (isRead && d && typeof d === 'object') {
          Cache.store.set('last:' + action, d);
        }
        loader.endCall(true);
        return d;
      },
      function (e) {
        loader.endCall(false);
        if (loader.active && !loader.failed) {
          loader.fail(e && e.message ? e.message : 'нет связи с сервером');
        }
        throw e;
      }
    );
  };

  console.log('dolzhok: cache.js v4 — стакан, кэш и индикатор активны');

})();
