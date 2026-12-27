'use strict';
/* Справка «Должок!»: кнопка «?», дисклеймер с аватаром автора и инструкцией (v5) */
(function () {
  /* Аватар автора. В приложении нет токена на users.get, поэтому динамически
     тянуть фото другого человека нельзя. Надёжный способ: положите файл с
     вашей аватаркой в корень приложения (например author.jpg) и впишите сюда
     'author.jpg'. Файл лежит рядом с приложением, ссылки ВК не протухают. */
  var AUTHOR_PHOTO_URL = ''; /* например: 'author.jpg' */
  var AUTHOR_PROFILE_URL = 'https://vk.ru/dimonos';

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
      });
  }

  var ALICE_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="aliceGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7b4dff"/><stop offset="1" stop-color="#ff5ea8"/></linearGradient></defs><circle cx="24" cy="24" r="22" fill="url(#aliceGrad)"/><path d="M15 32c2-9 5-14 9-14s7 5 9 14c-3-2-6-3-9-3s-6 1-9 3z" fill="#ffffff"/><circle cx="24" cy="14.5" r="2.6" fill="#ffffff"/></svg>';

  var CSS = [
    '.help-btn{background:none;color:#2c3a2f;font-size:20px;font-weight:700;line-height:1;',
      'padding:4px 10px;box-shadow:none;cursor:pointer;}',
    '.help-btn:hover{background:#edf4e8;box-shadow:none;}',
    '.help-overlay{position:fixed;top:0;right:0;bottom:0;left:0;background:rgba(30,42,33,.45);',
      'z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;}',
    '.help-overlay[hidden]{display:none !important;}',
    '.help-modal{position:relative;background:#fff;border-radius:16px;',
      'box-shadow:0 10px 30px rgba(30,42,33,.35);max-width:560px;width:100%;',
      'max-height:85vh;overflow:auto;padding:18px 20px 20px;}',
    '.help-close{position:absolute;top:8px;right:8px;background:none;border:0;font-size:22px;',
      'line-height:1;color:#7a8a7c;cursor:pointer;padding:6px 8px;border-radius:8px;}',
    '.help-close:hover{background:#f2f6ee;color:#2c3a2f;}',
    '.help-modal h3{margin:0 0 12px;font-size:19px;color:#2c3a2f;}',
    '.help-disclaimer p{margin:0 0 10px;font-size:14px;line-height:1.5;color:#3c4a3f;}',
    '.help-disclaimer ul{margin:0 0 10px;padding-left:20px;font-size:14px;line-height:1.5;color:#3c4a3f;}',
    '.help-disclaimer b{color:#2c3a2f;}',
    '.help-credit{display:flex;align-items:center;gap:8px;margin:12px 0 10px;',
      'font-size:14px;color:#3c4a3f;}',
    '.help-credit svg{width:22px;height:22px;flex:none;}',
    '.help-author-link{display:inline-flex;vertical-align:middle;margin-right:5px;',
      'text-decoration:none;}',
    '.help-author-link img{width:26px;height:26px;border-radius:50%;display:block;',
      'object-fit:cover;}',
    '.help-author-fallback{width:26px;height:26px;border-radius:50%;display:flex;',
      'align-items:center;justify-content:center;color:#fff;font-size:13px;',
      'font-weight:700;}',
    '.help-open-instr{display:block;margin:14px auto 0;padding:10px 18px;border:0;border-radius:10px;',
      'background:#5a9e6f;color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer;}',
    '.help-open-instr:hover{background:#519166;}',
    '.help-back{background:none;border:0;color:#3f7a4f;font:inherit;font-size:14px;cursor:pointer;',
      'padding:4px 8px;margin:-4px 0 8px;border-radius:8px;}',
    '.help-back:hover{background:#edf4e8;}',
    '.help-instr h4{margin:14px 0 6px;font-size:15px;color:#2c3a2f;}',
    '.help-instr p{margin:0 0 8px;font-size:14px;line-height:1.5;color:#3c4a3f;}',
    '.help-instr ul{margin:0 0 8px;padding-left:20px;font-size:14px;line-height:1.5;color:#3c4a3f;}'
  ];

  function injectStyles() {
    if (document.getElementById('dolzhok-help-style')) return;
    var st = document.createElement('style');
    st.id = 'dolzhok-help-style';
    st.textContent = CSS.join('\n');
    document.head.appendChild(st);
  }

  /* ---------- Аватар автора ---------- */
  function fallbackAvatar() {
    /* Сгенерированный цвет фона из имени, как у участников */
    var name = 'dimonos', h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    var el = document.createElement('span');
    el.className = 'help-author-fallback';
    el.style.background = 'hsl(' + h + ',45%,45%)';
    el.textContent = 'Д';
    return el;
  }

  function buildAuthorLink() {
    var link = document.createElement('a');
    link.className = 'help-author-link';
    link.href = AUTHOR_PROFILE_URL;
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = 'Написать автору';
    if (AUTHOR_PHOTO_URL) {
      var img = new Image();
      img.src = AUTHOR_PHOTO_URL;
      img.alt = 'аватар автора';
      img.onerror = function () {
        link.innerHTML = '';
        link.appendChild(fallbackAvatar());
      };
      link.appendChild(img);
    } else {
      link.appendChild(fallbackAvatar());
    }
    return link;
  }

  var overlay = null;

  function ensureModal() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'help-overlay';
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="help-modal" role="dialog" aria-modal="true">' +
        '<button class="help-close" type="button" title="Закрыть">\u00d7</button>' +
        '<div class="help-disclaimer" id="help-view-main">' +
          '<h3>О приложении «Должок! \u261d\ufe0f»</h3>' +
          '<p>«Должок! \u261d\ufe0f» — вспомогательный инструмент для учёта общих расходов ' +
          'и взаимных долгов дружеской компании. Приложение создано в свободное время ' +
          'и предоставляется «как есть».</p>' +
          '<p>Автор не несёт ответственности и не гарантирует:</p>' +
          '<ul>' +
            '<li><b>сохранность данных</b> — записи хранятся в общедоступных ресурсах и сервисах, ' +
            'удалить их можно так же легко, как внести; периодически копируйте важное сами;</li>' +
            '<li><b>достоверность и полноту данных</b>, введённых и размещённых пользователями;</li>' +
            '<li><b>бесперебойную работу</b> — приложение зависит от общедоступных ресурсов и ' +
            'сервисов, возможны перерывы, ошибки и изменения в их работе;</li>' +
            '<li><b>результат расчётов</b> — приложение лишь помогает посчитать; окончательные ' +
            'договорённости остаются за людьми, за споры и фактические денежные переводы между ' +
            'участниками автор ответственности не несёт.</li>' +
          '</ul>' +
          '<p>Данные вводятся самими участниками. При добавлении человека из ВК уведомление ' +
          'ему не приходит.</p>' +
          '<div class="help-credit">' + ALICE_LOGO +
            '<span>Приложение создано благодаря Алисе</span>' +
          '</div>' +
          '<p>Нашли ошибку или хотите предложить что-то — напишите автору: ' +
            '<span id="help-author-photo"></span>' +
            '<a href="https://vk.ru/dimonos" target="_blank" rel="noopener">vk.ru/dimonos</a>' +
          '</p>' +
          '<p>Используя приложение, вы соглашаетесь с этими условиями.</p>' +
          '<button class="help-open-instr" id="help-open-instr" type="button">Инструкция по использованию</button>' +
        '</div>' +
        '<div class="help-instr" id="help-view-instr" hidden>' +
          '<button class="help-back" type="button">\u2190 Назад</button>' +
          '<h3>Инструкция</h3>' +
          '<div id="help-instr-body"></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    var slot = overlay.querySelector('#help-author-photo');
    if (slot) slot.appendChild(buildAuthorLink());
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.querySelector('.help-close').addEventListener('click', close);
    overlay.querySelector('.help-back').addEventListener('click', function () { show('main'); });
    overlay.querySelector('#help-open-instr').addEventListener('click', function () { show('instr'); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay && !overlay.hidden) close();
    });
  }

  function renderInstr() {
    var body = overlay.querySelector('#help-instr-body');
    var data = window.DOLZHOK_INSTRUCTIONS;
    if (!data || !data.length) {
      body.innerHTML = '<p>Инструкция пока не заполнена.</p>';
      return;
    }
    body.innerHTML = data.map(function (s) {
      var paras = (s.text || []).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
      var items = (s.items || []).map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('');
      return '<h4>' + esc(s.title) + '</h4>' + paras + (items ? '<ul>' + items + '</ul>' : '');
    }).join('');
  }

  function show(which) {
    overlay.querySelector('#help-view-main').hidden = (which !== 'main');
    overlay.querySelector('#help-view-instr').hidden = (which !== 'instr');
  }

  function open() {
    injectStyles();
    ensureModal();
    renderInstr();
    show('main');
    overlay.hidden = false;
  }
  function close() { if (overlay) overlay.hidden = true; }

  function ensureButton() {
    var header = document.querySelector('.app-header');
    if (!header) return false;
    if (document.getElementById('help-btn')) return true;
    var btn = document.createElement('button');
    btn.className = 'help-btn';
    btn.id = 'help-btn';
    btn.type = 'button';
    btn.title = 'О приложении';
    btn.textContent = '?';
    var avatar = header.querySelector('.app-avatar');
    if (avatar && avatar.parentNode === header) header.insertBefore(btn, avatar);
    else header.appendChild(btn);
    btn.addEventListener('click', open);
    return true;
  }

  injectStyles();
  /* Шапку рисует ui.js — ждём её появления и вставляем кнопку перед аватаркой */
  var tries = 0;
  var timer = setInterval(function () {
    if (ensureButton() || ++tries > 150) clearInterval(timer);
  }, 100);
})();
