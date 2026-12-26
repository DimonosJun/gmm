'use strict';

/* ===== Должок! — кэш и заставка загрузки, v3 =====
   1) Хранилище: READ-ответы api складываются в localStorage,
      страницы читают их мгновенно (cacheGet/cacheSet/cacheDel/cacheIsFresh).
   2) Заставка «стакан сока» — один раз на сессию вкладки при открытии
      приложения; перезагрузка страницы и внутренние переходы её не
      показывают. Сок убывает по реальным ответам сервера, отрисовка
      догоняет плавно; при подвисании сети стакан вздрагивает; при
      ошибке — сообщение и кнопка «Повторить».
   3) Мини-индикатор «Обновляю…» в углу — только когда запрос висит
      дольше полусекунды и заставки уже нет.
   4) Хелпер свежести называется cacheIsFresh, чтобы не затирать
      isFresh из ui.js.
*/

(function () {

  /* ===== Хранилище ===== */

  const CACHE_TTL = 5 * 60 * 1000; /* 5 минут */
  const CACHE_PREFIX = 'dolzhok:cache:';

  function cacheUserKey() {
    try {
      if (window.VK_SIGN_PARAMS && window.VK_SIGN_PARAMS.vk_user_id) {
        return String(window.VK_SIGN_PARAMS.vk_user_id);
      }
    } catch (e) {}
    if (window.VK_USER_ID) return String(window.VK_USER_ID);
    return 'anon';
  }

  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function lsGet(k) {
    try {
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function fullKey(key) { return CACHE_PREFIX + cacheUserKey() + '|' + key; }

  window.Cache = {
    store: {
      set: function (key, data) { lsSet(fullKey(key), { t: Date.now(), d: data }); },
      get: function (key) {
        const r = lsGet(fullKey(key));
        if (!r) return null;
        if (Date.now() - r.t > CACHE_TTL) return null;
        return r.d;
      },
      peek: function (key) {
        const r = lsGet(fullKey(key));
        return r ? r.d : null;
      },
      remove: function (key) { try { localStorage.removeItem(fullKey(key)); } catch (e) {} }
    }
  };

  window.cacheGet = function (key) {
    const r = lsGet(fullKey(key));
    return r ? { v: r.d, t: r.t } : null;
  };
  window.cacheSet = function (key, data) { lsSet(fullKey(key), { t: Date.now(), d: data }); };
  window.cacheDel = function (key) { try { localStorage.removeItem(fullKey(key)); } catch (e) {} };
  window.cacheRemove = window.cacheDel;
  window.cacheIsFresh = function (entry) {
    return !!(entry && entry.t && (Date.now() - entry.t < CACHE_TTL));
  };
  window.cacheClear = function () {
    try {
      const p = CACHE_PREFIX + cacheUserKey() + '|';
      const kill = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf(p) === 0) kill.push(k);
      }
      kill.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
  };

  /* ===== Заставка «стакан сока» ===== */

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
    '#dolzhok-pill{position:fixed;bottom:12px;right:12px;z-index:9990;display:none;align-items:center;' +
      'gap:6px;background:rgba(255,255,255,.92);border:1px solid #d8c9a8;border-radius:14px;' +
      'padding:4px 10px;font-size:12px;color:#7a6543;box-shadow:0 2px 6px rgba(0,0,0,.08)}' +
    '#dolzhok-pill .dz-spin{width:10px;height:10px;border:2px solid #c9b78f;border-top-color:#4caf50;' +
      'border-radius:50%;animation:dz-rot .8s linear infinite}' +
    '@keyframes dz-rot{to{transform:rotate(360deg)}}';

  /* заставка — только на входной странице приложения */
  function isEntryPage() {
    try {
      const p = (location.pathname.split('/').pop() || '').toLowerCase();
      return p === '' || p === 'index.html';
    } catch (e) { return false; }
  }

  const PILL_DELAY = 500; /* показывать «Обновляю…» лишь если запрос висит дольше */

  const loader = {
    active: false,
    failed: false,
    done: 0,
    expected: 0,
    inflight: 0,
    flightStart: 0,
    pendingSince: 0,
    startedAt: 0,
    el: null,
    juice: null,
    cap: null,
    pct: null,
    glass: null,
    pill: null,

    init: function () {
      this.pill = document.createElement('div');
      this.pill.id = 'dolzhok-pill';
      this.pill.innerHTML = '<span class="dz-spin"></span>Обновляю…';
      document.body.appendChild(this.pill);

      if (!isEntryPage()) return; /* на внутренних экранах заставки нет */
      /* один раз на сессию вкладки: перезагрузка страницы и возвраты
         внутри приложения стакан не показывают */
      let booted = false;
      try { booted = sessionStorage.getItem('dolzhok:booted') !== null; } catch (e) {}
      if (booted) return;

      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.appendChild(style);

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
      this.startedAt = Date.now();

      const self = this;
      document.getElementById('dz-retry').addEventListener('click', function () {
        location.reload();
      });

      setInterval(function () { self.tick(); }, 300);
    },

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
      if (this.inflight === 1) {
        this.flightStart = Date.now();
        this.pendingSince = Date.now();
      }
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
      if (this.inflight === 0) { this.flightStart = 0; this.pendingSince = 0; }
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

    /* экран готов — сок допит, заставка растворяется.
       На тёплом старте даём соку хотя бы секунду: не мигаем. */
    finishMain: function () {
      if (!this.active || this.failed) return;
      this.setLevel(100);
      const elapsed = Date.now() - this.startedAt;
      const delay = Math.max(650, 1200 - elapsed);
      const ov = this.el, self = this;
      this.active = false;
      try { sessionStorage.setItem('dolzhok:booted', '1'); } catch (e) {}
      setTimeout(function () {
        ov.classList.add('dz-fade');
        setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 500);
        self.el = null;
      }, delay);
    },

    fail: function (msg) {
      if (!this.active || this.failed) return;
      this.failed = true;
      document.getElementById('dz-err-txt').textContent =
        'Не удалось загрузить данные' + (msg ? ': ' + msg : '');
      document.getElementById('dz-err').style.display = 'block';
      if (this.glass) this.glass.classList.remove('dz-shake');
    },

    tick: function () {
      if (this.active && !this.failed && this.glass) {
        const stuck = this.inflight > 0 && this.flightStart > 0 &&
          (Date.now() - this.flightStart > 4000);
        if (stuck) this.glass.classList.add('dz-shake');
        else this.glass.classList.remove('dz-shake');
      }
      /* мини-индикатор: только без заставки и после полусекунды ожидания */
      if (this.pill) {
        const show = !this.active && this.inflight > 0 && this.pendingSince > 0 &&
          (Date.now() - this.pendingSince > PILL_DELAY);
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

  window.api = function (action, params, opts) {
    const isUpload = !!(opts && opts.dataUrl);
    const isRead = !isUpload && !WRITE_RE.test(String(action || ''));
    loader.beginCall(action);
    let p;
    try {
      p = origApi.call(window, action, params, opts);
    } catch (e) {
      loader.endCall(false);
      throw e;
    }
    if (!p || typeof p.then !== 'function') {
      /* старый колбэк-стиль — не ломаем, только считаем */
      loader.endCall(true);
      return p;
    }
    return p.then(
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

})();
