// Follow the OS until the reader chooses a theme, including on lesson pages.
(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  try {
    const saved = localStorage.getItem('theme');
    if (['light', 'dark'].includes(saved)) root.dataset.theme = saved;
  } catch { /* Storage is optional. */ }
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme');
    if (!button) return;
    function update() {
      const current = root.dataset.theme || (system.matches ? 'dark' : 'light');
      const labels = { dark: 'oscuro', light: 'claro' };
      button.title = button.ariaLabel = 'Tema ' + labels[current] + '. Cambiar a ' +
        (current === 'dark' ? 'claro' : 'oscuro');
      button.dataset.current = current;
    }
    button.addEventListener('click', () => {
      root.dataset.theme = button.dataset.current === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch { /* optional */ }
      update();
    });
    system.addEventListener('change', update);
    window.addEventListener('pageshow', update);
    update();
  });
})();
