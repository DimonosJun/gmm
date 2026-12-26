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

  /* запись может лежать в скоупе другого пользователя (ключ созревал
     в разное время на разных страницах) — ищем ключ по всем скоупам */
  function scopeScan(key) {
    let best = null;
    try {
      const tail1 = '|' + key, tail2 = ':' + key;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k.indexOf('dolzhok:') !== 0) continue;
        if (!(k.slice(-tail1.length) === tail1 || k.slice(-tail2.length) === tail2)) continue;
        const r = lsGet(k);
        if (r && r.t && (!best || r.t > best.t)) best = r;
      }
    } catch (e) {}
    return best;
  }

  window.Cache = {
    store: {
      set: function (key, data) { lsSet(fullKey(key), { t: Date.now(), d: data }); },
      get: function (key) {
        const r = lsGet(fullKey(key)) || scopeScan(key);
        if (!r) return null;
        if (Date.now() - r.t > CACHE_TTL) return null;
        return r.d;
      },
      peek: function (key) {
        const r = lsGet(fullKey(key)) || scopeScan(key);
        return r ? r.d : null;
      },
      remove: function (key) { try { localStorage.removeItem(fullKey(key)); } catch (e) {} }
    }
  };

  window.cacheGet = function (key) {
    const r = lsGet(fullKey(key)) || scopeScan(key);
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

  /* ===== Стили заставки ===== */

  const CSS = '' +
    '#dolzhok-splash{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9999;' +
      'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'background:linear-gradient(#fdfaf4,#f3ead9);transition:opacity .45s ease;font-family:inherit}' +
    '#dolzhok-splash.dz-fade{opacity:0;pointer-events:none}' +
    '.dz-glass{position:relative;width:76px;height:106px;overflow:visible}' +
    '.dz-glass-body{position:absolute;left:0;top:14px;right:0;bottom:0;overflow:hidden;' +
      'background:rgba(255,255,255,.55);border:3px solid rgba(122,90,58,.55);' +
      'border-top:none;border-radius:6px 6px 26px 26px}' +
    '.dz-juice{position:absolute;left:0;right:0;bottom:0;height:0%;' +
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

  /* ===== Заставка «стакан сока» — только на входной странице ===== */

  function isEntryPage() {
    try {
      const p = (location.pathname.split('/').pop() || '').toLowerCase();
      return p === '' || p === 'index.html';
    } catch (e) { return false; }
  }

  const SPLASH_MAX_MS = 12000; /* страховка: стакан не висит дольше 12 секунд */

  const loader = {
    active: false,
    failed: false,
    finished: false,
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
      if (!isEntryPage()) return; /* на внутренних экранах заставки нет */

      const style = document.createElement('style');
      style.textContent = CSS;
      document.head.appendChild(style);

      const ov = document.createElement('div');
      ov.id = 'dolzhok-splash';
      ov.innerHTML =
        '<div class="dz-glass" id="dz-glass">' +
          '<div class="dz-straw"></div>' +
          '<div class="dz-glass-body">' +
            '<div class="dz-juice" id="dz-juice" style="height:0%">' +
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

    /* стакан НАПОЛНЯЕТСЯ: 0% -> 100% */
    setLevel: function (pct) {
      if (!this.active || this.failed) return;
      const lvl = Math.max(0, Math.min(100, pct));
      this.juice.style.height = lvl + '%';
      this.pct.textContent = Math.round(lvl) + '%';
    },

    recompute: function () {
      const exp = Math.max(this.expected, 1);
      const pct = Math.min(92, this.done / exp * 92);
      this.setLevel(pct);
    },

    /* шаг прогрева начался */
    beginStep: function (label) {
      if (!this.active || this.failed) return;
      this.expected++;
      if (label) this.cap.textContent = label;
      this.recompute();
    },

    /* шаг прогрева закончился */
    endStep: function (ok) {
      if (!this.active || this.failed) return;
      if (ok) { this.done++; this.recompute(); }
    },

    beginCall: function () {
      this.inflight++;
      if (this.inflight === 1) this.flightStart = Date.now();
    },

    endCall: function () {
      this.inflight = Math.max(0, this.inflight - 1);
      if (this.inflight === 0) this.flightStart = 0;
    },

    /* прогрев дошёл до конца — сок налит, заставка растворяется */
    finish: function () {
      if (!this.active || this.failed || this.finished) return;
      this.finished = true;
      this.active = false;
      this.setLevel(100);
      const elapsed = Date.now() - this.startedAt;
      const delay = Math.max(350, 800 - elapsed);
      const ov = this.el, self = this;
      setTimeout(function () {
        ov.classList.add('dz-fade');
        setTimeout(function () {
          if (ov.parentNode) ov.parentNode.removeChild(ov);
          self.el = null;
        }, 500);
      }, delay);
    },

    fail: function (msg) {
      if (!this.active || this.failed) return;
      this.failed = true;
      this.active = false;
      document.getElementById('dz-err-txt').textContent =
        'Не удалось загрузить данные' + (msg ? ': ' + msg : '');
      document.getElementById('dz-err').style.display = 'block';
      if (this.glass) this.glass.classList.remove('dz-shake');
    },

    tick: function () {
      if (!this.el) return;
      if (this.active && !this.failed && this.glass) {
        const stuck = this.inflight > 0 && this.flightStart > 0 &&
          (Date.now() - this.flightStart > 4000);
        if (stuck) this.glass.classList.add('dz-shake');
        else this.glass.classList.remove('dz-shake');
        /* страховка от зависания прогрева */
        if (Date.now() - this.startedAt > SPLASH_MAX_MS) this.finish();
      }
    }
  };

  loader.init();

  /* ===== Обёртка над api: READ-ответы — в кэш ===== */

  const origApi = window.api;
  const WRITE_RE = /(create|add|del|save|update|set|remove|edit|send|reg|join|upload)/i;

  window.api = function (action, params, opts) {
    const isUpload = !!(opts && opts.dataUrl);
    const isRead = !isUpload && !WRITE_RE.test(String(action || ''));
    loader.beginCall();
    let p;
    try {
      p = origApi.call(window, action, params, opts);
    } catch (e) {
      loader.endCall();
      throw e;
    }
    if (!p || typeof p.then !== 'function') {
      /* старый колбэк-стиль — не ломаем, только считаем */
      loader.endCall();
      return p;
    }
    return p.then(
      function (d) {
        if (isRead && d && typeof d === 'object') {
          try { Cache.store.set('last:' + action, d); } catch (e) {}
        }
        loader.endCall();
        return d;
      },
      function (e) {
        loader.endCall();
        if (loader.active && !loader.failed) {
          loader.fail(e && e.message ? e.message : 'нет связи с сервером');
        }
        throw e;
      }
    );
  };

  /* ===== Прогрев кэша под заставкой (только входная страница) ===== */

  const sleep = function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };

  function isFreshKey(key) {
    const r = lsGet(fullKey(key)) || scopeScan(key);
    return !!(r && r.t && (Date.now() - r.t < CACHE_TTL));
  }

  /* дата встречи: ISO или дд.ММ.гггг */
  function parseCreated(v) {
    if (!v) return 0;
    if (typeof v === 'number') return v;
    const s = String(v).trim();
    const m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if (m) { const t = new Date(+m[3], +m[2] - 1, +m[1]).getTime(); return isNaN(t) ? 0 : t; }
    const t = Date.parse(s);
    return isNaN(t) ? 0 : t;
  }

  /* список встреч из ответа getCompany: поле events/eventList,
     либо первый массив объектов с id и датой */
  function findEventsIn(resp) {
    if (!resp || typeof resp !== 'object') return [];
    let list = null;
    if (Array.isArray(resp.events)) list = resp.events;
    else if (Array.isArray(resp.eventList)) list = resp.eventList;
    if (!list) {
      for (const k in resp) {
        const v = resp[k];
        if (Array.isArray(v) && v.length && v[0] && v[0].id && (v[0].created || v[0].date)) { list = v; break; }
      }
    }
    if (!Array.isArray(list)) return [];
    return list.filter(function (e) { return e && e.id; }).slice()
      .sort(function (a, b) {
        return parseCreated(b.created || b.date) - parseCreated(a.created || a.date);
      });
  }

  /* ссылки на картинки из ответа getAvatars — прогреваем HTTP-кэш браузера */
  function collectImageUrls(data, out, seen) {
    if (!out) { out = []; seen = {}; }
    if (out.length > 200 || !data) return out;
    if (typeof data === 'string') {
      if (/^https?:\/\//i.test(data) && !seen[data]) { seen[data] = 1; out.push(data); }
      return out;
    }
    if (Array.isArray(data)) {
      for (let i = 0; i < data.length && out.length < 200; i++) collectImageUrls(data[i], out, seen);
      return out;
    }
    if (typeof data === 'object') {
      for (const k in data) {
        if (out.length >= 200) break;
        collectImageUrls(data[k], out, seen);
      }
    }
    return out;
  }

  async function prewarm() {
    /* 1) аватарки: список + сами картинки (оседают в HTTP-кэше браузера) */
    loader.beginStep('Загружаю фото…');
    let urls = [];
    try {
      const av = await api('getAvatars', {});
      if (av) urls = collectImageUrls(av);
    } catch (e) {}
    loader.endStep(true);
    urls.forEach(function (u) {
      try { const im = new Image(); im.src = u; } catch (e) {}
    });
    await sleep(150);

    /* 2) все компании пользователя */
    loader.beginStep('Загружаю компании…');
    let companies = null;
    try {
      const d = await api('getCompanies', {});
      if (d && d.companies) { companies = d.companies; cacheSet('companies', companies); }
    } catch (e) {}
    loader.endStep(!!companies);

    if (!companies) {
      /* компаний нет ни в сети, ни в кэше — экран с «Повторить» */
      if (!isFreshKey('companies')) loader.fail('нет связи с сервером');
      else loader.finish();
      return;
    }

    /* 3) данные каждой компании: участники, семьи, снимки */
    for (let ci = 0; ci < companies.length; ci++) {
      const c = companies[ci];
      if (!c || !c.id) continue;
      const ck = 'company:' + c.id;
      let comp = null;
      if (isFreshKey(ck)) {
        comp = Cache.store.peek(ck); /* свежо — из кэша, встречи всё равно догреем */
      } else {
        loader.beginStep('Загружаю компанию…');
        try {
          comp = await api('getCompany', { companyId: c.id });
          if (comp) cacheSet(ck, comp);
        } catch (e) {}
        loader.endStep(!!comp);
        await sleep(150);
      }
      if (!comp) continue;

      /* 4) две последние встречи компании (по created), целиком:
            участники, покупки и снимки семей приходят внутри getEvent */
      const evs = findEventsIn(comp).slice(0, 2);
      for (let ei = 0; ei < evs.length; ei++) {
        const ev = evs[ei];
        const ek = 'event:' + ev.id;
        if (isFreshKey(ek)) continue;
        loader.beginStep('Загружаю встречу…');
        try {
          const ed = await api('getEvent', { eventId: ev.id, companyId: c.id });
          if (ed) Cache.store.set(ek, ed);
        } catch (e) {}
        loader.endStep(true);
        await sleep(150);
      }
    }

    loader.finish();
    console.log('dolzhok: прогрев завершён — компаний ' + companies.length +
      ', шагов сделано ' + loader.done + ', картинок ' + urls.length);
  }

  setTimeout(function () { prewarm().catch(function (e) {
    console.log('dolzhok: прогрев прерван', e && e.message);
    loader.finish();
  }); }, 300);

  console.log('dolzhok: cache.js v9 — активен');

})();
