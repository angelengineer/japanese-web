// Quiz UI shared by the verb page (index.html) and the adjective page
// (adjetivos.html). Depends on window.wanakana and window.DRILL, the page's
// configuration (js/drill-verbos.js, js/drill-adjetivos.js):
//   engine   {VOICES, INFLS, voiceById, inflById, allCombos, conjugate}
//   items    the word list ({k, r, es, ej, …}); allows(item, combo)
//   store    localStorage prefix · noun  'verbos' · classKey/classes/classLegend
//   meta(item)  line above the word · voiceGroups / inflGroups  settings groups
//   optional: firstRelease, extraForms(item), examples (Spanish of the
//   rewritten example), emptyHint
(function () {
  'use strict';

  const D = window.DRILL;
  const { VOICES, INFLS, voiceById, inflById, allCombos, conjugate } = D.engine;
  const VERBS = D.items;
  const verbAllows = D.allows;
  const $ = (id) => document.getElementById(id);

  // --- persistence (per-browser convenience only; everything works without it)

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(D.store + key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(D.store + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    },
  };

  const DEFAULTS = {
    voices: VOICES.map((v) => v.id),
    infls: INFLS.map((i) => i.id),
    aff: true, neg: true,
    plain: true, polite: true,
    groups: Object.keys(D.classes),
    showKanji: true, furigana: true, showEs: true, showGroup: true,
  };
  const settings = Object.assign({}, DEFAULTS, store.get('settings', {}));

  // Voices and forms added after a browser saved its settings start enabled
  // there too. `seen` records which ids that browser has already been offered.
  const current = { voices: VOICES.map((v) => v.id), infls: INFLS.map((i) => i.id) };
  const seen = store.get('seen', D.firstRelease || current);
  for (const [name, list] of [['voices', VOICES], ['infls', INFLS]]) {
    for (const { id } of list) if (!seen[name].includes(id) && !settings[name].includes(id)) settings[name].push(id);
  }
  store.set('seen', current);
  store.set('settings', settings);
  let formStats = store.get('stats', {});
  let best = store.get('best', 0);

  // Presets only replace pool filters. Keep a custom selection available
  // when trying a preset, and leave all display preferences alone.
  const filters = ['groups', 'voices', 'infls', 'aff', 'neg', 'plain', 'polite'];
  const selection = () => Object.fromEntries(filters.map(key => [key, settings[key]]));
  const modes = [
    { name: 'Todas las formas', hint: 'Práctica variada' },
    { name: 'Esenciales', hint: 'Presente, pasado y forma て', voices: ['plain'], infls: ['pres', 'past', 'te'] },
    ...D.modes,
  ];
  function matches(mode) {
    return filters.every(key => {
      const expected = mode[key] ?? DEFAULTS[key];
      const actual = settings[key];
      return Array.isArray(expected)
        ? expected.length === actual.length && expected.every(id => actual.includes(id))
        : expected === actual;
    });
  }
  let custom = store.get('custom', null);
  function renderModes() {
    if (!modes.some(matches) && pool.length) {
      custom = selection();
      store.set('custom', custom);
    }
    const choices = custom ? [...modes, { name: 'Mi selección', ...custom }] : modes;
    $('modes').innerHTML = choices.map((mode, i) =>
      `<button data-mode="${i}" aria-pressed="${matches(mode)}">${mode.name}` +
      (mode.hint ? `<small>${mode.hint}</small>` : '') + '</button>').join('');
  }

  function applyMode(index) {
    const mode = modes[index] || custom;
    if (!mode || matches(mode)) return;
    for (const key of filters) settings[key] = mode[key] ?? DEFAULTS[key];
    store.set('settings', settings);
    renderSettings();
    rebuildPool();
    next();
  }

  // --- text helpers ------------------------------------------------------------

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KANJI = '\\u4e00-\\u9fff\\u3400-\\u4dbf々〆ヶ';
  const isKanjiRun = (s) => new RegExp('^[' + KANJI + ']+$').test(s);
  const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Align a kanji spelling with its reading and return <ruby> HTML, one ruby
  // per kanji run: 持って来る / もってくる → 持(も)って来(く)る.
  function ruby(k, r) {
    if (!new RegExp('[' + KANJI + ']').test(k)) return esc(k);
    const segs = k.match(new RegExp('[' + KANJI + ']+|[^' + KANJI + ']+', 'g'));
    const pattern = '^' + segs.map((s) => (isKanjiRun(s) ? '(.+?)' : '(' + reEsc(toHira(s)) + ')')).join('') + '$';
    const m = toHira(r).match(new RegExp(pattern));
    if (!m) return `<ruby>${esc(k)}<rt>${esc(r)}</rt></ruby>`;
    return segs.map((s, i) => (isKanjiRun(s) ? `<ruby>${esc(s)}<rt>${esc(m[i + 1])}</rt></ruby>` : esc(s))).join('');
  }

  // Notion example sentences: "電車(でんしゃ)の席(せき)が… — Quedó libre…",
  // parsed into segments {s, rt}; rt is the furigana of a kanji run.
  function parseJa(ja) {
    const segs = [];
    const re = new RegExp('([' + KANJI + ']+)[(（]([^)）]+)[)）]', 'g');
    let at = 0, m;
    while ((m = re.exec(ja))) {
      if (m.index > at) segs.push({ s: ja.slice(at, m.index) });
      segs.push({ s: m[1], rt: m[2] });
      at = re.lastIndex;
    }
    if (at < ja.length) segs.push({ s: ja.slice(at) });
    return segs;
  }
  const segHTML = (g) => (g.rt ? `<ruby>${esc(g.s)}<rt>${esc(g.rt)}</rt></ruby>` : esc(g.s));

  // Every spelling (kanji and kana) of every form of word vi, longest first,
  // plus the page's extra forms (〜ている, so 住んでいます is recognised).
  const formCache = new Map();
  function knownForms(vi) {
    if (formCache.has(vi)) return formCache.get(vi);
    const v = VERBS[vi];
    const set = new Set([v.k, v.r]);
    for (const c of COMBOS) {
      if (!verbAllows(v, c)) continue;
      for (const a of conjugate(v, c).answers) { set.add(a.k); set.add(a.r); }
    }
    for (const f of D.extraForms ? D.extraForms(v) : []) { set.add(f.k); set.add(f.r); }
    const list = [...set].sort((a, b) => b.length - a.length);
    formCache.set(vi, list);
    return list;
  }

  // Forms that cannot end a sentence get "…" instead of the original 。
  const OPEN_ENDED = ['te', 'ba', 'tara', 'tari', 'nagara', 'temo', 'adv', 'kara', 'node', 'noni'];

  // The example with its final verb swapped for `ans`: {html, prefix}, or null
  // when the sentence does not end in a recognisable form of the verb.
  function rewriteExample(vi, segs, ans, combo) {
    const surface = segs.map((g) => g.s).join('');
    const body = surface.replace(/[。．.！!？?」]+$/, '');
    const hit = knownForms(vi).find((f) => body.endsWith(f));
    if (!hit) return null;
    const cut = body.length - hit.length;
    let html = '', pos = 0;
    for (const g of segs) {
      if (pos >= cut) break;
      const end = pos + g.s.length;
      if (end <= cut) html += segHTML(g);
      else if (g.rt) return null; // the verb starts inside a kanji compound
      else html += esc(g.s.slice(0, cut - pos));
      pos = end;
    }
    const tailPunct = OPEN_ENDED.includes(combo.infl) ? '…' : surface.slice(body.length);
    return { html: `${html}<mark>${ruby(ans.k, ans.r)}</mark>${esc(tailPunct)}`, prefix: body.slice(0, cut) };
  }

  // Spanish for the rewritten example, from data/examples_es.js. Each entry
  // holds [present, present neg, past, past neg] per voice, plus [volitional,
  // imperative, imperative neg] for plain/causative; the connective forms are
  // built on top of those. Politeness does not change the Spanish.
  const lc = (s) => (/^[¡¿]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
  const bare = (s) => s.replace(/[.。…]+$/, '');
  function spanishFor(vi, combo, prefix) {
    const v = VERBS[vi];
    const e = (D.examples || {})[v.k + '|' + v.r];
    const t = e && e.src === prefix && e[combo.voice];
    if (!t) return null;
    const pres = t[combo.neg ? 1 : 0], past = t[combo.neg ? 3 : 2];
    switch (combo.infl) {
      case 'pres': return pres;
      case 'past': return past;
      case 'te': return bare(past) + ' y…';
      case 'ba': return 'Si ' + lc(bare(pres)) + '…';
      case 'tara': return 'Cuando ' + lc(bare(past)) + '…';
      case 'tari': return bare(past) + ', entre otras cosas…';
      case 'nagara': return 'Mientras ' + lc(bare(pres)) + '…';
      case 'sou': return 'Parece que ' + lc(pres);
      case 'vol': return t[4] || null;
      case 'imp': return t[combo.neg ? 6 : 5] || null;
    }
    return null;
  }

  function exampleHTML(vi, ans, combo) {
    const ej = VERBS[vi].ej;
    if (!ej) return '';
    const [ja, es] = ej.split(/\s+[—–-]\s+/);
    const segs = parseJa(ja);
    const original = segs.map(segHTML).join('');
    const rewritten = rewriteExample(vi, segs, ans, combo);
    const esHTML = es ? `<div class="es">${esc(es)}</div>` : '';
    if (!rewritten) return `<div class="example"><div class="ja" lang="ja">${original}</div>${esHTML}</div>`;
    const tr = spanishFor(vi, combo, rewritten.prefix);
    return `<div class="example">
        <div class="lbl">Transformación de práctica</div>
        <div class="ja" lang="ja">${rewritten.html}</div>${tr ? `<div class="es">${esc(tr)}</div>` : ''}
        <div class="lbl">Frase original</div>
        <div class="ja orig" lang="ja">${original}</div>${esHTML}
      </div>`;
  }

  // Comparison key: NFKC, no spaces, katakana folded to hiragana (ー kept).
  const norm = (s) => toHira(s.normalize('NFKC').replace(/\s+/g, ''));

  // --- question pool -----------------------------------------------------------

  const COMBOS = allCombos();
  const comboKey = (c) => `${c.voice}|${c.infl}|${+c.neg}|${+c.pol}`;

  function comboEnabled(c) {
    return settings.voices.includes(c.voice) && settings.infls.includes(c.infl) &&
      (c.neg ? settings.neg : settings.aff) && (c.pol ? settings.polite : settings.plain);
  }

  let pool = []; // [{combo, verbs: [index]}]
  function rebuildPool() {
    const verbIdx = VERBS.map((v, i) => i).filter((i) => settings.groups.includes(VERBS[i][D.classKey]));
    pool = COMBOS.filter(comboEnabled)
      .map((combo) => ({ combo, verbs: verbIdx.filter((i) => verbAllows(VERBS[i], combo)) }))
      .filter((p) => p.verbs.length);
    const n = pool.reduce((a, p) => a + p.verbs.length, 0);
    // Name the section that left the pool empty instead of a generic warning.
    const empty = [
      !settings.voices.length && D.voiceGroups[0][1],
      !settings.infls.length && 'Forma',
      !settings.aff && !settings.neg && 'Afirmativo o Negativo',
      !settings.plain && !settings.polite && 'Llano o Cortés',
      !settings.groups.length && D.classLegend,
    ].filter(Boolean);
    const el = $('pool-count');
    el.textContent = pool.length
      ? `${pool.length} formas · ${verbIdx.length} ${D.noun} · ${n.toLocaleString('es')} preguntas posibles`
      : empty.length
        ? `Sin preguntas: marca al menos una opción en ${empty.join(', ')}.`
        : `Sin preguntas: esas bases y formas no se combinan entre sí${D.emptyHint ? ` (${D.emptyHint})` : ''}. Activa otra forma.`;
    el.classList.toggle('warn', !pool.length);
    retry = retry.filter(r => enabled(r));
    renderModes();
  }

  function enabled(question) {
    return comboEnabled(question.combo) && settings.groups.includes(VERBS[question.verb][D.classKey]);
  }

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // Missed questions come back a few turns later.
  let retry = [];
  let lastVerb = -1;

  function nextQuestion(advance) {
    if (advance) retry.forEach((r) => r.due--);
    const i = retry.findIndex((r) => r.due <= 0);
    if (i >= 0) return retry.splice(i, 1)[0];
    if (!pool.length) return null;
    const p = pick(pool);
    let v = pick(p.verbs);
    if (v === lastVerb && p.verbs.length > 1) v = pick(p.verbs);
    return { verb: v, combo: p.combo };
  }

  // --- rendering ---------------------------------------------------------------

  let q = null;          // current question {verb, combo}
  let result = null;     // conjugate() output for q
  let answered = false;
  let streak = 0, ok = 0, total = 0;

  function chips(c) {
    const v = voiceById[c.voice], inf = inflById[c.infl];
    const out = [];
    if (c.voice !== 'plain') out.push(['voice', v.jp, v.es]);
    out.push(['infl', inf.jp, inf.es]);
    if (inf.neg) out.push(['neg', c.neg ? '否定' : '肯定', c.neg ? 'Negativo' : 'Afirmativo']);
    if (inf.pol) out.push(['pol', c.pol ? '丁寧' : '普通', c.pol ? 'Cortés' : 'Llano']);
    return out.map(([cls, ja, es]) => `<span class="chip ${cls}"><span class="ja" lang="ja">${ja}</span><span class="es">${es}</span></span>`).join('');
  }

  function glossText(c) {
    const parts = [voiceById[c.voice].gloss, inflById[c.infl].gloss].filter(Boolean);
    return parts.length ? parts.join(' · ') : '';
  }

  function renderQuestion() {
    const card = $('card');
    card.classList.toggle('no-furigana', !settings.furigana);
    $('answer-form').hidden = !q;
    card.classList.toggle('inactive', !q);
    if (!q) {
      $('verb').innerHTML = 'No hay preguntas con estos filtros.<br><button data-open="settings-panel">Revisar ajustes</button>';
      $('meta').textContent = $('meaning').textContent = $('form').innerHTML = $('gloss').textContent = '';
      return;
    }
    const v = VERBS[q.verb];
    $('meta').textContent = settings.showGroup ? D.meta(v) : '';
    $('verb').innerHTML = settings.showKanji ? ruby(v.k, v.r) : esc(v.r);
    $('meaning').textContent = settings.showEs ? v.es : '';
    $('form').innerHTML = chips(q.combo);
    $('gloss').textContent = glossText(q.combo);
    result = conjugate(v, q.combo);
  }

  function next(focus = true) {
    q = nextQuestion(answered);
    if (q) lastVerb = q.verb;
    answered = false;
    const input = $('answer');
    input.value = '';
    input.className = '';
    input.readOnly = false;
    $('submit').textContent = 'Comprobar';
    $('skip').hidden = false;
    $('feedback').hidden = true;
    renderQuestion();
    if (focus && q && !document.querySelector('dialog[open]')) {
      input.focus({ preventScroll: true });
      revealCard();
    }
  }

  function revealCard() {
    const card = $('card');
    if (card.getBoundingClientRect().top < 0 || $('submit').getBoundingClientRect().bottom > innerHeight)
      card.scrollIntoView({ block: 'start' });
  }

  function record(correct) {
    total++;
    if (correct) { ok++; streak++; } else { streak = 0; }
    if (streak > best) { best = streak; store.set('best', best); }
    const key = comboKey(q.combo);
    const s = formStats[key] || [0, 0];
    formStats[key] = [s[0] + (correct ? 1 : 0), s[1] + 1];
    store.set('stats', formStats);
    retry = retry.filter(r => r.verb !== q.verb || comboKey(r.combo) !== key);
    if (!correct) retry.push({ verb: q.verb, combo: q.combo, due: 4 });
    $('streak').textContent = streak;
    $('best').textContent = best;
    $('score').textContent = `${ok}/${total}`;
    renderStats();
  }

  function check(skipped) {
    if (!q) return;
    const input = $('answer');
    let raw = input.value.trim();
    if (!skipped && !raw) return;
    if (/[a-z]/i.test(raw)) raw = wanakana.toKana(raw);  // trailing "n", unconverted romaji
    input.value = raw;
    const given = norm(raw);
    const correct = !skipped && result.answers.some((a) => norm(a.r) === given || norm(a.k) === given);
    record(correct);
    answered = true;
    input.readOnly = true;
    input.className = correct ? 'ok' : 'bad';
    $('submit').textContent = 'Siguiente';
    $('skip').hidden = true;
    renderFeedback(correct, skipped ? '' : raw);
    $('submit').focus({ preventScroll: true });
    const feedback = $('feedback').getBoundingClientRect();
    if (feedback.bottom > innerHeight) {
      // Keep Siguiente on screen even when the example spans several lines.
      const room = $('submit').getBoundingClientRect().top - 12;
      window.scrollBy(0, Math.max(0, Math.min(room, feedback.bottom - innerHeight + 10)));
    }
  }

  function renderFeedback(correct, given) {
    const v = VERBS[q.verb];
    const [main, ...alts] = result.answers;
    const chain = [ruby(v.k, v.r)];
    if (result.base) chain.push(ruby(result.base.k, result.base.r));
    if (!result.base || result.base.k !== main.k) chain.push(ruby(main.k, main.r));
    const altText = alts.map((a) => (a.k !== a.r ? `${a.k}（${a.r}）` : a.r)).join('、 ');
    const fb = $('feedback');
    fb.className = 'feedback ' + (correct ? 'ok' : 'bad');
    fb.innerHTML = `
      <h2>${correct ? '✓ Correcto' : given ? '✗ Incorrecto' : 'Para repasar'}</h2>
      ${given && !correct ? `<div class="row"><span>Tu respuesta</span><span class="ans wrong" lang="ja">${esc(given)}</span></div>` : ''}
      <div class="row"><span>Respuesta</span><span class="ans" lang="ja">${ruby(main.k, main.r)}</span></div>
      ${alts.length ? `<div class="row"><span>También vale</span><span class="alt" lang="ja">${esc(altText)}</span></div>` : ''}
      <div class="row"><span>Derivación</span><span class="chain" lang="ja">${chain.join('<span class="arrow">→</span>')}</span></div>
      <div class="row"><span>Significado</span><span>${esc(v.es)}</span></div>
      <nav class="rules" aria-label="Consultar reglas">
        ${q.combo.voice !== 'plain' ? ruleLink('voz', voiceById[q.combo.voice]) : ''}
        ${ruleLink('forma', inflById[q.combo.infl])}
      </nav>
      ${exampleHTML(q.verb, main, q.combo)}`;
    fb.hidden = false;
  }

  function ruleLink(type, rule) {
    // たい inflects like an い adjective. なる and すぎる turn adjectives into verbs.
    const guide = type === 'forma' ? D.inflectionGuide(q.combo.voice) : $('help').getAttribute('href');
    return `<a href="${guide}#${type}-${rule.id}" target="_blank" rel="noopener">Ver regla · ${esc(rule.es)} ↗</a>`;
  }

  // --- settings panel ------------------------------------------------------------

  function optHTML(name, value, checked, ja, es) {
    return `<label class="opt"><input type="checkbox" data-set="${name}" value="${value}" ${checked ? 'checked' : ''}>` +
      `<span>${ja ? `<span class="ja" lang="ja">${ja}</span>` : ''}${es}</span></label>`;
  }

  // Settings groups: [cat in the engine, legend]. No cat = the original set.
  const VOICE_GROUPS = D.voiceGroups;
  const INFL_GROUPS = D.inflGroups;

  function renderSettings() {
    const s = settings;
    const groups = (name, list, defs) => defs.map(([cat, legend]) => `
      <fieldset><legend>${legend}</legend>
      <div class="bulk"><button type="button" data-bulk="all">Todas</button>
        <button type="button" data-bulk="none">Ninguna</button></div>
      <div class="opts">
        ${list.filter((x) => x.cat === cat).map((x) => optHTML(name, x.id, s[name].includes(x.id), x.jp, x.es)).join('')}
      </div></fieldset>`).join('');
    $('settings').innerHTML = `
      ${groups('voices', VOICES, VOICE_GROUPS)}
      ${groups('infls', INFLS, INFL_GROUPS)}
      <fieldset><legend>Polaridad y registro</legend><div class="opts">
        ${optHTML('aff', 1, s.aff, '肯定', 'Afirmativo')}${optHTML('neg', 1, s.neg, '否定', 'Negativo')}
        ${optHTML('plain', 1, s.plain, '普通', 'Llano')}${optHTML('polite', 1, s.polite, '丁寧', 'Cortés')}
      </div></fieldset>
      <fieldset><legend>${D.classLegend}</legend><div class="opts">
        ${Object.entries(D.classes).map(([g, name]) => optHTML('groups', g, s.groups.includes(g), '', name)).join('')}
      </div></fieldset>
      <fieldset><legend>Mostrar</legend><div class="opts">
        ${optHTML('showKanji', 1, s.showKanji, '漢字', 'Kanji')}${optHTML('furigana', 1, s.furigana, 'ふりがな', 'Furigana')}
        ${optHTML('showEs', 1, s.showEs, '', 'Traducción')}${optHTML('showGroup', 1, s.showGroup, '', D.metaLabel)}
      </div></fieldset>`;
  }

  function onSettingChange(e) {
    const t = e.target;
    const name = t.dataset.set;
    if (!name) return;
    settings[name] = Array.isArray(settings[name])
      ? [...$('settings').querySelectorAll(`[data-set="${name}"]:checked`)].map(input => input.value)
      : t.checked;
    store.set('settings', settings);
    const displayOnly = ['showKanji', 'furigana', 'showEs', 'showGroup'].includes(name);
    if (displayOnly) { renderQuestion(); return; }
    rebuildPool();
    if (!q || !enabled(q)) next(false);
  }

  // --- per-form stats ------------------------------------------------------------

  function renderStats() {
    const agg = {};
    for (const [key, [good, n]] of Object.entries(formStats)) {
      const [voice, infl] = key.split('|');
      if (!voiceById[voice] || !inflById[infl]) continue;
      const k = voice + '|' + infl;
      agg[k] = agg[k] || [0, 0];
      agg[k][0] += good; agg[k][1] += n;
    }
    const rows = Object.entries(agg).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]);
    if (!rows.length) { $('form-stats').innerHTML = '<p class="empty">Todavía no hay respuestas.</p>'; return; }
    $('form-stats').innerHTML = `<table class="stats-table"><thead><tr><th>Forma</th><th></th><th class="num">Aciertos</th></tr></thead><tbody>` +
      rows.map(([k, [good, n]]) => {
        const [voice, infl] = k.split('|');
        const pct = Math.round((100 * good) / n);
        const name = (voice === 'plain' ? '' : voiceById[voice].jp + '・') + inflById[infl].jp;
        const es = (voice === 'plain' ? '' : voiceById[voice].es + ' · ') + inflById[infl].es;
        return `<tr><td><span class="jp">${name}</span> <small>${es}</small></td>` +
          `<td><div class="bar ${pct < 70 ? 'low' : ''}"><i style="width:${pct}%"></i></div></td>` +
          `<td class="num">${good}/${n} (${pct}%)</td></tr>`;
      }).join('') + '</tbody></table>';
  }

  // --- wiring ----------------------------------------------------------------------

  function init() {
    $('item-count').textContent = VERBS.length;
    $('best').textContent = best;
    renderSettings();
    rebuildPool();
    renderStats();

    wanakana.bind($('answer'), { IMEMode: 'toHiragana' });

    $('answer-form').addEventListener('submit', (e) => {
      e.preventDefault();
      answered ? next() : check(false);
    });
    $('skip').addEventListener('click', () => { if (!answered) check(true); });
    document.addEventListener('click', e => {
      const opener = e.target.closest('[data-open]');
      if (opener) $(opener.dataset.open).showModal();
      if (e.target.closest('.close')) e.target.closest('dialog').close();
    });
    $('modes').addEventListener('click', e => {
      const button = e.target.closest('[data-mode]');
      if (button) applyMode(Number(button.dataset.mode));
    });
    $('settings').addEventListener('click', e => {
      if (!e.target.dataset.bulk) return;
      const inputs = e.target.closest('fieldset').querySelectorAll('input');
      for (const input of inputs) input.checked = e.target.dataset.bulk === 'all';
      inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
    });
    $('settings').addEventListener('change', onSettingChange);
    $('settings-panel').addEventListener('close', revealCard);
    $('reset-stats').addEventListener('click', () => {
      if (!confirm('¿Borrar todas las estadísticas guardadas?')) return;
      formStats = {}; best = streak = ok = total = 0;
      $('score').textContent = '0/0';
      $('streak').textContent = 0;
      store.set('stats', formStats); store.set('best', 0);
      $('best').textContent = 0;
      renderStats();
    });

    next(matchMedia('(pointer: fine)').matches);
  }

  init();
})();
