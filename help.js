'use strict';
/* Справка «Должок!»: кнопка «?» в шапке, окно с дисклеймером и инструкцией (v3) */
(function () {
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
      });
  }

  var AUTHOR_URL = 'https://vk.ru/dimonos';
  var AUTHOR_ID = 'dimonos';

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
    '.help-alisa-line{display:flex;align-items:center;gap:6px;}',
    '.help-alisa-line svg{width:20px;height:20px;flex:0 0 auto;border-radius:50%;',
      'box-shadow:0 1px 3px rgba(30,42,33,.2);}',
    '.help-open-instr{display:block;margin:14px auto 0;padding:10px 18px;border:0;border-radius:10px;',
      'background:#5a9e6f;color:#fff;font:inherit;font-size:15px;font-weight:600;cursor:pointer;}',
    '.help-open-instr:hover{background:#519166;}',
    '.help-back{background:none;border:0;color:#3f7a4f;font:inherit;font-size:14px;cursor:pointer;',
      'padding:4px 8px;margin:-4px 0 8px;border-radius:8px;}',
    '.help-back:hover{background:#edf4e8;}',
    '.help-instr h4{margin:14px 0 6px;font-size:15px;color:#2c3a2f;}',
    '.help-instr p{margin:0 0 8px;font-size:14px;line-height:1.5;color:#3c4a3f;}',
    '.help-instr ul{margin:0 0 8px;padding-left:20px;font-size:14px;line-height:1.5;color:#3c4a3f;}',
    '.help-author-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
    '.help-author-avatar{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;',
      'width:40px;height:40px;border-radius:50%;overflow:hidden;text-decoration:none;',
      'font-size:15px;font-weight:700;color:#fff;box-shadow:0 1px 3px rgba(30,42,33,.25);}',
    '.help-author-avatar img{width:100%;height:100%;object-fit:cover;display:block;}',
    '.help-author-avatar:hover{opacity:.88;}',
    '.help-author-nick{color:#3f7a4f;font-weight:600;text-decoration:none;}',
    '.help-author-nick:hover{text-decoration:underline;}'
  ];

  function injectStyles() {
    if (document.getElementById('dolzhok-help-style')) return;
    var st = document.createElement('style');
    st.id = 'dolzhok-help-style';
    st.textContent = CSS.join('\n');
    document.head.appendChild(st);
  }

  /* Цвет-заглушка аватарки автора: генерируется из имени, как у участников */
  function authorFallbackColor() {
    var h = 0, s = 'Димон';
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return 'hsl(' + (h % 360) + ',55%,45%)';
  }

  /* Логотип Алисы — встроенный SVG, работает без сети */
  function alisaLogoSvg() {
    return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-label="Алиса">' +
      '<defs><linearGradient id="dolzhok-alisa-grad" x1="0" y1="1" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#ff3fd8"/><stop offset="1" stop-color="#5b4cf5"/>' +
      '</linearGradient></defs>' +
      '<circle cx="50" cy="50" r="48" fill="url(#dolzhok-alisa-grad)"/>' +
      '<path d="M50 36 L71 64 L29 64 Z" fill="#fff" stroke="#fff" stroke-width="14" ' +
      'stroke-linejoin="round"/></svg>';
  }

  /* Аватар автора: VK API users.get по фиксированному профилю dimonos.
     Пробуем vk-bridge под любыми глобальными именами, затем обёртку window.api.
     Если ни один способ не найден — сообщаем в консоль, остаётся цветная заглушка. */
  function tryFetchAuthorPhoto(done) {
    var params = { user_ids: AUTHOR_ID, fields: 'photo_200', v: '5.131' };
    var settled = false;
    function finish(r) {
      if (settled) return; settled = true;
      try {
        var u = r && r.response && r.response[0];
        done(u && u.photo_200 ? u.photo_200 : null);
      } catch (e) { done(null); }
    }
    function fail() { if (!settled) { settled = true; done(null); } }

    var candidates = [window.vkBridge, window.bridge, window.vk && window.vk.Bridge];
    for (var i = 0; i < candidates.length; i++) {
      var b = candidates[i];
      if (!b) continue;
      var owner = b, send = b.send;
      if (typeof send !== 'function') {
        owner = b.default; send = owner && owner.send;
      }
      if (typeof send !== 'function') continue;
      try {
        send.call(owner, 'VKWebAppCallAPIMethod',
          { method: 'users.get', params: params, request_id: 'dolzhok-help-author' })
          .then(finish, fail);
        return;
      } catch (e1) {}
    }
    try {
      if (typeof window.api === 'function') {
        window.api('users.get', params, finish);
        return;
      }
    } catch (e2) {}
    console.warn('help.js: аватар автора не загрузился — не найден способ вызвать VK API ' +
      '(vk-bridge или window.api). Проверьте, как определена fetchProfile.');
    fail();
  }

  function loadAuthorAvatar() {
    var el = document.getElementById('help-author-avatar');
    if (!el || el.dataset.photo === '1') return;
    tryFetchAuthorPhoto(function (url) {
      if (url && el && el.isConnected) {
        el.innerHTML = '<img alt="Аватар автора" src="' + esc(url) + '">';
        el.dataset.photo = '1';
      }
    });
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
            '<li><b>бесперебойную работу</b> — приложение зависит от общедоступных ресурсов и сервисов, ' +
            'возможны перерывы, ошибки и изменения в их работе;</li>' +
            '<li><b>результат расчётов</b> — приложение лишь помогает посчитать; окончательные ' +
            'договорённости остаются за людьми, за споры и фактические денежные переводы между ' +
            'участниками автор ответственности не несёт.</li>' +
          '</ul>' +
          '<p>Данные вводятся самими участниками. При добавлении человека из ВК уведомление ему ' +
          'не приходит.</p>' +
          '<p class="help-alisa-line">Приложение создано благодаря Алисе ' + alisaLogoSvg() + '</p>' +
          '<p class="help-author-line">Нашли ошибку или хотите предложить что-то — напишите автору: ' +
          '<a class="help-author-avatar" id="help-author-avatar" href="' + AUTHOR_URL + '" ' +
          'target="_blank" rel="noopener" title="Написать автору" ' +
          'style="background:' + authorFallbackColor() + '">Д</a> ' +
          '<a class="help-author-nick" href="' + AUTHOR_URL + '" target="_blank" rel="noopener">vk.ru/dimonos</a></p>' +
          '<button class="help-open-instr" id="help-open-instr" type="button">Инструкция по использованию</button>' +
        '</div>' +
        '<div class="help-instr" id="help-view-instr" hidden>' +
          '<button class="help-back" type="button">\u2190 Назад</button>' +
          '<h3>Инструкция</h3>' +
          '<div id="help-instr-body"></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);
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
    loadAuthorAvatar();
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
