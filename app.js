// Шаг 1. Каркас: инициализация VK Bridge, своё имя/аватарка, заглушка списка компаний.
// Никаких данных и расчётов здесь нет — только запуск и отрисовка заглушки.

// Глобальная переменная из browser.min.js называется vkBridge — создаём короткий синоним.
const bridge = window.vkBridge;

;(async () => {
  // --- 1. Инициализация моста с VK ---
  try {
    await bridge.send('VKWebAppInit');
    document.getElementById('status').textContent = 'VK Bridge подключён.';
  } catch (e) {
    // Если мост не поднялся — это не VK-окружение (открыли просто в браузере).
    // Показываем заглушку от своего имени, чтобы не падать на шаге 1.
    console.warn('VK Bridge init failed:', e);
    document.getElementById('status').textContent = 'Открыто вне VK — режим заглушки.';
  }

  // --- 2. Кто открыл приложение ---
  let me = { id: 0, first_name: 'Гость', last_name: '', photo_100: '' };
  try {
    const r = await bridge.send('VKWebAppGetUserInfo');
    if (r && r.id) me = r;
  } catch (e) {
    console.warn('VKWebAppGetUserInfo failed:', e);
  }

  // --- 3. Отрисовка себя ---
  const initial = (me.first_name || 'Г').charAt(0).toUpperCase();
  const bg = avatarColor(me.id || 'gost');
  document.getElementById('my-avatar').textContent = initial;
  document.getElementById('my-avatar').style.background = bg;
  document.getElementById('my-name').textContent =
    `${me.first_name || ''} ${me.last_name || ''}`.trim() || 'Гость';
  document.getElementById('my-id').textContent = `VK id: ${me.id || '—'}`;
  document.getElementById('status').textContent = 'Готово. Шаг 1 — каркас.';

  // --- 4. Заглушка списка компаний ---
  // На шаге 1 данных нет — показываем «пусто». Заполнение — шаг 2.
  document.getElementById('companies-empty').style.display = 'block';
  document.getElementById('companies-list').style.display = 'none';

  // --- 5. Кнопка «Создать компанию» — пока просто заглушка ---
  document.getElementById('btn-new-company').addEventListener('click', () => {
    // Шаг 2: здесь откроется форма создания компании.
    // Сейчас — единственная видимая реакция, чтобы убедиться, что клик работает.
    document.getElementById('status').textContent = 'Кнопка работает. Форма — шаг 2.';
  });

  // --- Утилита: детерминированный цвет аватарки-заглушки ---
  function avatarColor(seed) {
    const colors = ['#E04A4A','#E08A2B','#D9B433','#4BB36D','#3B9BD8','#8A6FD0','#D86FD0','#7A7A7A'];
    let h = 0;
    const s = String(seed);
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return colors[Math.abs(h) % colors.length];
  }
})();
