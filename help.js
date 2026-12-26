'use strict';
/* Справка «Должок!»: кнопка «?» в шапке, окно с дисклеймером и инструкцией (v1) */
(function () {
  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/[&<>"']/g, function (c) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
      });
  }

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
          '<p>Приложение «Должок! \u261d\ufe0f» — вспомогательный инструмент для учёта общих расходов ' +
          'и взаимных долгов дружеской компании.</p>' +
          '<p>Автор приложения не несёт ответственности:</p>' +
          '<ul>' +
            '<li>за достоверность и полноту данных, введённых и размещённых пользователями;</li>' +
            '<li>за корректность итоговых расчётов в реальных жизненных ситуациях — приложение только ' +
            'помогает посчитать, окончательные договорённости остаются за людьми;</li>' +
            '<li>за фактические денежные переводы и споры между участниками.</li>' +
          '</ul>' +
          '<p>Данные вводятся самими участниками. При добавлении человека из ВК уведомление ему не ' +
          'приходит. Используя приложение, вы соглашаетесь с этими условиями.</p>' +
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
