// The catalogue and individual lessons share bookmarks by stable filename.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const buttons = [...document.querySelectorAll('.save')];
  const catalogue = !!$('topics');
  const read = key => {
    try { return localStorage.getItem('grammar:' + key); } catch { return null; }
  };
  function write(key, value) {
    try { localStorage.setItem('grammar:' + key, value); }
    catch { /* The catalogue still works without storage. */ }
  }

  function paint(button) {
    const saved = button.ariaPressed === 'true';
    const label = saved ? 'Quitar de guardadas' : 'Guardar ficha';
    button.title = button.ariaLabel = label + ' ' + button.dataset.sheet.slice(0, 2);
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 4q0-2 2-2h10q2 0 2 2v17l-7-5-7 5z"/></svg>';
    if (!catalogue) button.append(saved ? 'Guardada' : 'Guardar');
    button.hidden = false;
  }

  function refresh() {
    for (const button of buttons) {
      button.ariaPressed = read(button.dataset.sheet) === '1' ? 'true' : 'false';
      paint(button);
    }
    if (!catalogue) {
      write('last', buttons[0].dataset.sheet);
      return;
    }
    const last = read('last');
    const saved = buttons.find(btn => btn.dataset.sheet === last);
    $('resume').hidden = !saved;
    if (saved) {
      $('resume').href = last;
      $('resume').textContent = 'Continuar · ' + saved.parentElement.querySelector('strong').textContent + ' →';
    }
    filter();
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      button.ariaPressed = button.ariaPressed === 'true' ? 'false' : 'true';
      write(button.dataset.sheet, button.ariaPressed === 'true' ? '1' : '0');
      paint(button);
      if (catalogue) filter();
    });
  }
  window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });

  if (!catalogue) {
    refresh();
    // Preserve column labels and isolate wide tables from the page scroll.
    for (const table of document.querySelectorAll('table')) {
      const wrap = document.createElement('div');
      wrap.className = 'table-scroll';
      table.before(wrap);
      wrap.append(table);
    }
    const sections = document.querySelectorAll('h2, .entry .term');
    if (sections.length > 1) {
      const select = document.createElement('select');
      select.ariaLabel = 'Secciones de la ficha';
      select.add(new Option('Ir a una sección…', ''));
      sections.forEach((section, i) => {
        section.id ||= 'apartado-' + (i + 1);
        const copy = section.cloneNode(true);
        copy.querySelectorAll('rt').forEach(rt => rt.remove());
        select.add(new Option(copy.textContent, section.id));
      });
      select.addEventListener('change', () => {
        if (select.value) location.hash = select.value;
        select.value = '';
      });
      document.querySelector('header').after(select);
    }
    return;
  }

  // Latin vowel accents are optional. Keep Japanese dakuten (か vs が).
  const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  const q = $('q');
  const levels = [...document.querySelectorAll('[data-level]')];
  const params = new URLSearchParams(location.search);
  let level = levels.find(btn => btn.dataset.level === params.get('nivel'))?.dataset.level || '';
  let savedOnly = params.has('guardadas');
  q.value = params.get('q') || '';
  const groups = [...document.querySelectorAll('.block')].map(section => ({
    section,
    link: document.querySelector('#topics a[href="#' + section.id + '"]'),
    items: [...section.querySelectorAll('li')].map(row => ({
      row, search: fold(row.dataset.q + ' ' + row.querySelector('a').textContent),
      save: row.querySelector('.save'),
    })),
  }));

  function filter() {
    const words = fold(q.value).split(/\s+/).filter(Boolean);
    let count = 0;
    for (const { section, link, items } of groups) {
      let n = 0;
      for (const { row, search, save } of items) {
        row.hidden = !row.dataset.levels.includes(level) ||
          (savedOnly && save.ariaPressed !== 'true') || !words.every(w => search.includes(w));
        if (!row.hidden) n++;
      }
      section.hidden = link.hidden = !n;
      link.querySelector('small').textContent = n;
      count += n;
    }
    for (const button of levels) button.ariaPressed = String(level === button.dataset.level);
    $('saved').ariaPressed = String(savedOnly);
    $('count').textContent = count + (count === 1 ? ' ficha' : ' fichas');
    $('clear').hidden = !words.length && !level && !savedOnly;
    $('topics').hidden = !count;
    $('none').hidden = count > 0;
    $('none').textContent = savedOnly && !buttons.some(b => b.ariaPressed === 'true')
      ? 'Todavía no tienes fichas guardadas. Quita los filtros y pulsa el marcador junto a una ficha.'
      : 'No hay coincidencias. Prueba otro término o cambia de nivel.';
  }

  function update() {
    filter();
    const url = new URL(location.href);
    url.hash = '';
    for (const [key, value] of [['nivel', level], ['q', q.value], ['guardadas', savedOnly && '1']]) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    // file: pages cannot always replace their query string.
    if (location.protocol !== 'file:') history.replaceState(null, '', url);
    // Keep the first match visible even when filtering from deep in the list.
    if (document.querySelector('.library').getBoundingClientRect().top < 0)
      document.querySelector('.library').scrollIntoView();
  }
  $('topics').open = matchMedia('(min-width: 861px)').matches;
  $('topics').addEventListener('click', e => {
    if (e.target.closest('a') && matchMedia('(max-width: 860px)').matches) $('topics').open = false;
  });
  q.addEventListener('input', update);
  levels.forEach(btn => btn.addEventListener('click', () => { level = btn.dataset.level; update(); }));
  $('saved').addEventListener('click', () => { savedOnly = !savedOnly; update(); });
  $('clear').addEventListener('click', () => {
    q.value = level = '';
    savedOnly = false;
    update();
    q.focus();
  });
  document.querySelector('.tools').hidden = false;
  refresh();
})();
