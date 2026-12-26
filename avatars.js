'use strict';

/* ===== Должок! — аватарки компаний, гостей и встреч ===== */

/* ---------- 4. Аватарки ---------- */
  const avStore = { company: {}, participant: {}, event: {} };
  function avFor(type, id) {
    const m = avStore[type] || {};
    return m[String(id)] || "";
  }

  /* Инициалы по правилу:
     два слова и больше — первые буквы первого и второго слова, обе заглавные (АН, ИС);
     одно слово — первые две буквы: первая заглавная, вторая строчная (Ан). */
  function initialsFor(name) {
    const s = String(name || "").trim().replace(/\s+/g, " ");
    if (!s) return "?";
    const parts = s.split(" ");
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    const w = parts[0];
    if (w.length === 1) return w[0].toUpperCase();
    return w[0].toUpperCase() + w[1].toLowerCase();
  }

  /* Стабильный цвет по имени: одинаковое имя — одинаковый цвет,
     у разных имён цвета почти всегда различаются. */
  function nameColor(name) {
    const s = String(name || "").toLowerCase();
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return "hsl(" + (h % 360) + ", 62%, 44%)";
  }

  function avatarHtml(url, name, size) {
    const cls = "avatar av-" + (size || "md");
    const letter = esc(initialsFor(name));
    const col = nameColor(name);
    if (url) {
      return "<span class=\"" + cls + "\" data-letter=\"" + letter + "\" data-color=\"" + col + "\">" +
        "<img src=\"" + esc(url) + "\" alt=\"\" onerror=\"window.__avImgFail && window.__avImgFail(this)\"></span>";
    }
    return "<span class=\"" + cls + "\" style=\"background:" + col + "\">" +
      "<span class=\"av-letter\">" + letter + "</span></span>";
  }
  window.__avImgFail = function (img) {
    const box = img && img.parentNode;
    if (!box) return;
    img.remove();
    const col = box.getAttribute("data-color");
    if (col) box.style.background = col;
    const sp = document.createElement("span");
    sp.className = "av-letter";
    sp.innerHTML = box.getAttribute("data-letter") || "?";
    box.appendChild(sp);
  };

  async function loadAvatars(companyId) {
    try {
      const d = await api("getAvatars", { companyId: companyId || "" });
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
          const cv = document.createElement("canvas");
          cv.width = w; cv.height = h;
          const cx = cv.getContext("2d");
          cx.fillStyle = "#fff";
          cx.fillRect(0, 0, w, h);
          cx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          cb(cv.toDataURL("image/jpeg", 0.85));
        } catch (e) { URL.revokeObjectURL(url); cb(null); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); cb(null); };
      img.src = url;
    } catch (e) { cb(null); }
  }

  function uploadAvatar(type, id, file, companyId, cb) {
    const fail = function (why) {
      setMsg("Не удалось загрузить аватарку: " + why, true);
      if (cb) cb(null);
    };
    /* Подтверждение сохранения: ответ на POST до клиента не доходит,
       поэтому смотрим на факт — появилась ли на сервере НОВАЯ ссылка
       на картинку (она меняется при каждой загрузке). Опрос до 15 секунд. */
    function confirmSave(before, d) {
      let tries = 0;
      const tick = function () {
        loadAvatars(companyId || "").then(function () {
          const now = avFor(type, id);
          if (now && now !== before) {
            setMsg("");
            if (typeof window.avatarsChanged === "function") window.avatarsChanged();
            if (cb) cb(d || { ok: true, avatarOk: true, type: type, id: String(id), url: now });
            return;
          }
          tries++;
          if (tries < 8) setTimeout(tick, 2000);
          else fail("сервер не подтвердил сохранение — проверьте аватарку через минуту");
        });
      };
      tick();
    }
    const send = function (dataUrl) {
      if (!dataUrl) { fail("файл не читается"); return; }
      const before = avFor(type, id);
      api("setAvatar", { type: type, id: id, companyId: companyId || "", dataUrl: dataUrl }, { dataUrl: true })
        .then(function (d) {
          if (d && d.avatarOk) return confirmSave(before, d);
          confirmSave(before, null); /* ответ нечитаем — сохранение подтверждаем опросом */
        })
        .catch(function (e) { fail((e && e.message) || "нет связи с сервером"); });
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
window.nameColor = nameColor;
