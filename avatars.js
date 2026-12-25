'use strict';

/* ===== Должок! — аватарки компаний, гостей и встреч ===== */
  /* ---------- 4. Аватарки ---------- */
  const avStore = { company: {}, participant: {}, event: {} };
  function avFor(type, id) {
    const m = avStore[type] || {};
    return m[String(id)] || '';
  }
  function avatarHtml(url, name, size) {
    const cls = 'avatar av-' + (size || 'md');
    const letter = esc(initialsFor(name));
    if (url) {
      /* сразу отдаём рабочую форму ссылки ВК (без u=, с cs=50x50) */
      const src = (typeof normVkPhoto === 'function') ? normVkPhoto(url) : url;
      return '<span class="' + cls + '" data-letter="' + letter + '">' +
        '<img src="' + esc(src) + '" alt="" onerror="window.__avImgFail && window.__avImgFail(this)"></span>';
    }
    return '<span class="' + cls + '"><span class="av-letter">' + letter + '</span></span>';
  }
  /* Ошибка загрузки фото. Хук из photos.js на этой же ошибке перезапрашивает
     картинку в рабочем виде — не сносим её раньше времени: инициалы только
     если починить не удалось (вторая ошибка). */
  window.__avImgFail = function (img) {
    const box = img && img.parentNode;
    if (!box) return;
    function dropToLetter() {
      img.remove();
      const sp = document.createElement('span');
      sp.className = 'av-letter';
      sp.innerHTML = box.getAttribute('data-letter') || '?';
      box.appendChild(sp);
    }
    const ds = img.dataset;
    if (ds && ds.vkRetry) {
      if (ds.vkDone) { dropToLetter(); return; }
      ds.vkDone = '1';
      return;
    }
    dropToLetter();
  };

  async function loadAvatars(companyId) {
    try {
      const d = await api('getAvatars', { companyId: companyId || '' });
      const a = (d && d.avatars) ? d.avatars : (d || {});
      avStore.company = a.company || {};
      avStore.participant = a.participant || {};
      avStore.event = a.event || {};
    } catch (e) {}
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
    const send = function (dataUrl) {
      if (!dataUrl) { fail('файл не читается'); return; }
      api('setAvatar', { type: type, id: id, companyId: companyId || '', dataUrl: dataUrl }, { dataUrl: true })
        .then(function (d) {
          if (!d || !d.avatarOk) { fail('сервер не подтвердил сохранение'); return; }
          loadAvatars(companyId || '').then(function () {
            if (typeof window.avatarsChanged === 'function') window.avatarsChanged();
            if (cb) cb(d);
          });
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