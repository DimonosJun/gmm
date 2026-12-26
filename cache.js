'use strict';

/* ===== Должок! — кэш, заставка и прогрев, v7 =====
   1) Хранилище: READ-ответы api складываются в localStorage.
      Чтение ищет запись и в «чужом» скоупе (id пользователя ВК
      созревает в разное время) — берём самую свежую.
   2) Заставка «стакан сока» — на КАЖДОМ запуске страницы (и на первом,
      и на внутренних переходах). Гаснет, как только экран отрисован
      (при живом кэше — почти мгновенно), при ошибке сети — экран
      «Повторить».
   3) Прогрев: в фоне запрашиваются все компании пользователя,
      данные каждой компании и две последние её встречи
      (участники, семьи, покупки и аватарки приходят внутри этих
      ответов). К моменту клика всё уже в кэше.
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

  /* чтение с поиском по всем скоупам: если в своём нет — берём самую свежую */
  function readAnyScope(key) {
    const own = lsGet(fullKey(key));
    if (own) return own;
    try {
      let best = null;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf(CACHE_PREFIX) === 0 &&
            k.length > key.length && k.slice(-key.length - 1) === '|' + key) {
          const rec = lsGet(k);
          if (rec && (!best || rec.t > best.t)) best = rec;
        }
      }
      return best;
    } catch (e) { return null; }
  }

  window.Cache = {
    store: {
      set: function (key, data) { lsSet(fullKey(key), { t: Date.now(), d: data }); },
      get: function (key) {
        const r = readAnyScope(key);
        if (!r) return null;
        if (Date.now() - r.t > CACHE_TTL) return null;
        return r.d;
      },
      peek: function (key) {
        const r = readAnyScope(key);
        return r ? r.d : null;
      },
      remove: function (key) {
        try {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.indexOf(CACHE_PREFIX) === 0 &&
                k.length > key.length && k.slice(-key.length - 1) === '|' + key) {
              localStorage.removeItem(k);
            }
          }
        } catch (e) {}
      }
    }
  };

  window.cacheGet = function (key) {
    const r = readAnyScope(key);
    return r ? { v: r.d, t: r.t } : null;
  };
  window.cacheSet = function (key, data) { lsSet(fullKey(key), { t: Date.now(), d: data }); };
  window.cacheDel = function (key) { window.Cache.store.remove(key); };
  window.cacheRemove = window.cacheDel;
  window.cacheIsFresh = function (entry) {
    return !!(entry && entry.t && (Date.now() - entry.t < CACHE_TTL));
  };
  window.cacheClear = function () {
    try {
      const kill = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf(CACHE_PREFIX) === 0) kill.push(k);
      }
      kill.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
  };

  /* ===== Заставка «стакан сока» — на каждом запуске страницы ===== */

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
    '@keyframes dz-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-1.5px)}75%{transform:translateX(1.5px)}}';

  const loader = {
    active: false,
    failed: false,
    done: 0,
    expected: 0,
    inflight: 0,
    flightStart: 0,
    startedAt: 0,
    el: null,
    juice: null,
    cap: null,
    pct: null,
    glass: null,

    init: function () {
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

      /* страховка: если страница так и не отрисовалась (ошибка скрипта),
         через 12 секунд всё равно убираем заставку */
      setTimeout(function () { if (self.active) self.finishMain(); }, 12000);
    },

    setLevel: function (pct) {
      if (!this.active || this.failed || !this.juice) return;
      const lvl = Math.max(0, 100 - pct);
      this.juice.style.height = lvl + '%';
      if (this.pct) this.pct.textContent = pct + '%';
    },

    recompute: function () {
      const exp = Math.max(this.expected, 1);
      this.setLevel(Math.min(92, Math.round(this.done / exp * 92)));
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

    finishMain: function () {
      if (!this.active || this.failed) return;
      this.setLevel(100);
      const elapsed = Date.now() - this.startedAt;
      /* на тёплом кэше заставка всё же мелькает хотя бы полсекунды — не мигаем */
      const delay = Math.max(500, 900 - elapsed);
      const ov = this.el, self = this;
      this.active = false;
      setTimeout(function () {
        ov.classList.add('dz-fade');
        setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 500);
        self.el = null;
      }, delay);
    },

    fail: function (msg) {
      if (!this.active || this.failed) return;
      this.failed = true;
      const t = document.getElementById('dz-err-txt');
      if (t) t.textContent = 'Не удалось загрузить данные' + (msg ? ': ' + msg : '');
      const e = document.getElementById('dz-err');
      if (e) e.style.display = 'block';
      if (this.glass) this.glass.classList.remove('dz-shake');
    },

    tick: function () {
      if (this.active && !this.failed && this.glass) {
        const stuck = this.inflight > 0 && this.flightStart > 0 &&
          (Date.now() - this.flightStart > 4000);
        if (stuck) this.glass.classList.add('dz-shake');
        else this.glass.classList.remove('dz-shake');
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

  /* ===== Прогрев: все компании + 2 последние встречи каждой ===== */

  function parseWhen(v) {
    if (!v) return 0;
    if (typeof v === 'number') return v;
    const s = String(v);
    let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]).getTime();
    const t = Date.parse(s);
    return isNaN(t) ? 0 : t;
  }

  function isFreshKey(key) {
    const r = readAnyScope(key);
    return !!(r && Date.now() - r.t < CACHE_TTL);
  }

  const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  async function warmup() {
    if (typeof window.api !== 'function') return;
    try { if (sessionStorage.getItem('dolzhok:warm')) return; } catch (e) {}

    let companies = null;
    if (isFreshKey('companies')) {
      companies = Cache.store.peek('companies') || [];
    } else {
      try {
        const d = await api('getCompanies');
        companies = (d && d.companies) || [];
        Cache.store.set('companies', companies);
      } catch (e) { return; } /* сети нет — прогрев просто не состоится */
    }

    let eventsDone = 0;
    for (let i = 0; i < companies.length; i++) {
      const c = companies[i];
      if (!c || !c.id) continue;
      let d = null;
      if (!isFreshKey('company:' + c.id)) {
        try {
          d = await api('getCompany', { companyId: c.id });
          Cache.store.set('company:' + c.id, d);
        } catch (e) { continue; }
      } else {
        d = Cache.store.peek('company:' + c.id);
      }
      const evs = (d && (d.events || d.eventList)) || [];
      const two = evs.slice()
        .sort(function (a, b) { return parseWhen(b.created) - parseWhen(a.created); })
        .slice(0, 2);
      for (let j = 0; j < two.length; j++) {
        if (!two[j] || !two[j].id) continue;
        if (!isFreshKey('event:' + two[j].id)) {
          try {
            const ed = await api('getEvent', { eventId: two[j].id, companyId: c.id });
            Cache.store.set('event:' + two[j].id, ed);
            eventsDone++;
          } catch (e) { /* встреча пропустится — не критично */ }
          await wait(150); /* не душим Google Tables очередью запросов */
        }
      }
    }

    try { sessionStorage.setItem('dolzhok:warm', '1'); } catch (e) {}
    console.log('dolzhok: прогрев завершён — компаний ' + companies.length +
      ', встреч догрето ' + eventsDone);
  }

  /* запускаем прогрев после того, как страница начала работать,
     чтобы не конкурировать с её первым запросом */
  setTimeout(warmup, 2500);

  console.log('dolzhok: cache.js v7 — активен');

})();
