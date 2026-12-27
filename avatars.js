'use strict';

/* ===== Должок! — аватарки компаний, гостей и встреч (v11: кэш ссылок в localStorage) ===== */
  /* ---------- 4. Аватарки ---------- */
  const avStore = { company: {}, participant: {}, event: {} };
  function avFor(type, id) {
    const m = avStore[type] || {};
    return m[String(id)] || '';
  }

  /* --- цвет и инициалы аватарки без фото --- */
  const AV_HUES = [4, 16, 26, 36, 60, 90, 130, 160, 180, 200, 220, 260, 280, 300, 330];
  function colorFor(name) {
    const s = String(name || '');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    const hue = AV_HUES[h % AV_HUES.length];
    return 'hsl(' + hue + ',55%,45%)';
  }
  function initialsFor(name) {
    const s = String(name || '').trim().replace(/\s+/g, ' ');
    if (!s) return '?';
    const parts = s.split(' ');
    if (parts.length >= 2) {
      return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    }
    const w = parts[0];
    if (w.length < 2) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.charAt(1).toLowerCase();
  }
  /* локальные ссылки: чужие переопределения global initialsFor нас не сломают */
  const _initials = initialsFor;
  const _color = colorFor;

  function avatarHtml(url, name, size) {
    const cls = 'avatar av-' + (size || 'md');
    const letter = esc(_initials(name));
    const bg = _color(name);
    if (url) {
      return '<span class="' + cls + '" data-letter="' + letter + '" style="background:' + bg + '">' +
        '<img src="' + esc(url) + '" alt="" onerror="window.__avImgFail && window.__avImgFail(this)"></span>';
    }
    return '<span class="' + cls + '" style="background:' + bg + '"><span class="av-letter" style="color:#fff">' + letter + '</span></span>';
  }
  window.__avImgFail = function (img) {
    const box = img && img.parentNode;
    if (!box) return;
    img.remove();
    const sp = document.createElement('span');
    sp.className = 'av-letter';
    sp.style.color = '#fff';
    sp.innerHTML = box.getAttribute('data-letter') || '?';
    box.appendChild(sp);
  };

  /* кэш ссылок аватарок в localStorage: при повторных открытиях
     аватарки рисуются вместе со списком, без ожидания сети */
  const AV_CACHE_PREFIX = 'dolzhokAvatars:';
  const AV_CACHE_MS = 10 * 60 * 1000; /* 10 минут */

  function avCacheGet(key) {
    try {
      const raw = localStorage.getItem(AV_CACHE_PREFIX + key);
      if (!raw) return null;
      const w = JSON.parse(raw);
      if (w && w.v && (Date.now() - (w.t || 0)) < AV_CACHE_MS) return w.v;
    } catch (e) {}
    return null;
  }
  function avCacheSet(key, v) {
    try { localStorage.setItem(AV_CACHE_PREFIX + key, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
  }
  function applyAvatars(a) {
    avStore.company = (a && a.company) || {};
    avStore.participant = (a && a.participant) || {};
    avStore.event = (a && a.event) || {};
  }
  async function fetchAvatars(key, companyId) {
    const before = JSON.stringify(avStore);
    try {
      const d = await api('getAvatars', { companyId: companyId || '' });
      const a = (d && d.avatars) ? d.avatars : (d || {});
      applyAvatars(a);
      avCacheSet(key, a);
    } catch (e) { return false; }
    return JSON.stringify(avStore) !== before;
  }
  async function loadAvatars(companyId) {
    const key = companyId || 'all';
    const cached = avCacheGet(key);
    if (cached) {
      applyAvatars(cached);
      /* фоном освежаем кэш; если что-то изменилось — перерисовка через avatarsChanged */
      fetchAvatars(key, companyId).then(function (changed) {
        if (changed) {
          try { if (typeof window.avatarsChanged === 'function') window.avatarsChanged(); } catch (e) {}
        }
      });
      return;
    }
    await fetchAvatars(key, companyId);
  }

  function resizeToDataUrl(file, cb) {
    try {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = function () {
        try {
          const max = 512;
          let w = img.width, h = img.height;
          if (w > max || h > max) {
            const k = max / Math.max(w, h);
            w = Math.round(w * k); h = Math.round(h * k);
          }
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          cx.fillStyle = '#fff';
          cx.fillRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          cb(cv.toDataURL('image/jpeg', 0.85));
        } catch (e) { URL.revokeObjectURL(url); cb(null); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
      img.src = url;
    } catch (e) { cb(null); }
  }

  function uploadAvatar(type, id, file, companyId, cb) {
    const fail = function (why) {
      setMsg('Не удалось загрузить аватарку: ' + why, true);
      if (cb) cb(null);
    };
    /* Подтверждение сохранения: ответ на POST до клиента не доходит,
       поэтому смотрим на факт — появилась ли на сервере НОВАЯ ссылка
       на картинку (она меняется при каждой загрузке). Опрос до 15 секунд. */
    function confirmSave(before, d) {
      let tries = 0;
      const tick = function () {
        loadAvatars(companyId || '').then(function () {
          const now = avFor(type, id);
          if (now && now !== before) {
            setMsg('');
            if (typeof window.avatarsChanged === 'function') window.avatarsChanged();
            if (cb) cb(d || { ok: true, avatarOk: true, type: type, id: String(id), url: now });
            return;
          }
          tries++;
          if (tries < 8) setTimeout(tick, 2000);
          else fail('сервер не подтвердил сохранение — проверьте аватарку через минуту');
        });
      };
      tick();
    }
    const send = function (dataUrl) {
      if (!dataUrl) { fail('файл не читается'); return; }
      const before = avFor(type, id);
      api('setAvatar', { type: type, id: id, companyId: companyId || '', dataUrl: dataUrl }, { dataUrl: true })
        .then(function (d) {
          if (d && d.avatarOk) return confirmSave(before, d);
          confirmSave(before, null); /* ответ нечитаем — сохранение подтверждаем опросом */
        })
        .catch(function (e) { fail((e && e.message) || 'нет связи с сервером'); });
    };
    if (!file) { send(null); return; }
    resizeToDataUrl(file, function (dUrl) {
      if (dUrl) { send(dUrl); return; }
      const reader = new FileReader();
      reader.onload = function () { send(String(reader.result)); };
      reader.onerror = function () { send(null); };
      reader.readAsDataURL(file);
    });
  }

window.loadAvatars = loadAvatars;
window.avFor = avFor;
window.avatarHtml = avatarHtml;
window.uploadAvatar = uploadAvatar;
window.initialsFor = initialsFor;
window.colorFor = colorFor;
