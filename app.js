// Заглушка для проверки: библиотека + связь с ВК.
const bridge = window.vkBridge;
const $ = (id) => document.getElementById(id);

(async () => {
  if (!bridge) {
    $('status').textContent = 'Библиотека vk-bridge не загрузилась — файла bridge.min.js нет или путь неверный';
    return;
  }
  let ok = false;
  try {
    await bridge.send('VKWebAppInit');
    ok = true;
    $('status').textContent = 'VK подключён!';
  } catch (e) {
    $('status').textContent = 'VK ответил ошибкой: ' + e;
  }
  if (!ok) {
    setTimeout(() => {
      if (!ok) $('status').textContent = 'VK не ответил — вне ВК это норма. Главное: библиотека загрузилась.';
    }, 3000);
  }
  $('btn').addEventListener('click', () => { $('status').textContent = 'Работает!'; });
})();
