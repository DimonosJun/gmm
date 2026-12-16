// app.js
const bridge = window.vkBridge;
const $ = (id) => document.getElementById(id);

(async () => {
  try {
    await bridge.send('VKWebAppInit');
    $('status').textContent = 'VK подключён!';
  } catch (e) {
    $('status').textContent = 'VK не отвечает: ' + e;
  }
  const btn = $('btn');
  btn.textContent = 'Нажми меня';
  btn.addEventListener('click', () => { $('status').textContent = 'Работает!'; });
})();
