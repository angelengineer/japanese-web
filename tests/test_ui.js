// Optional Chrome smoke test. Run against a local static server (see README).
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function drill(page, url) {
  await page.goto(url);
  const modes = page.locator('#modes button');
  for (const index of [2, 3, 0, 1]) {
    await modes.nth(index).click();
    assert.equal(await modes.nth(index).getAttribute('aria-pressed'), 'true');
    assert(await page.isVisible('#answer'));
  }
  await page.click('#skip');
  assert.equal(await page.textContent('#score'), '0/1');
  const rule = await page.getAttribute('.rules a', 'href');
  await page.keyboard.press('Enter');
  assert(await page.isHidden('#feedback'));
  assert(await page.locator('#verb').evaluate(el => el.getBoundingClientRect().top >= 0));
  const skippedClass = await page.textContent('#meta');
  await page.click('#skip');
  await page.click('[data-open="settings-panel"]');
  const group = await page.evaluate(() => {
    const d = window.DRILL;
    return Object.keys(d.classes).find(key => document.getElementById('meta').textContent.startsWith(d.classes[key]));
  });
  assert(group);
  await page.click('[data-set="groups"][value="' + group + '"] + span');
  await page.keyboard.press('Escape');
  for (let turn = 0; turn < 5; turn++) {
    assert.notEqual(await page.textContent('#meta'), skippedClass);
    await page.click('#skip');
    await page.click('#submit');
  }
  await modes.first().click();
  await page.reload();
  await modes.last().click();
  assert.equal(await modes.last().innerText(), 'Mi selección');
  assert.equal(await page.isChecked('[data-set="groups"][value="' + group + '"]'), false);
  await page.click('[data-open="settings-panel"]');
  await page.locator('[data-bulk="none"]').first().click();
  assert(await page.isHidden('#answer'));
  await page.locator('[data-bulk="all"]').first().click();
  assert(await page.isVisible('#answer'));
  await page.keyboard.press('Escape');
  await page.click('[data-open="results"]');
  assert(await page.isVisible('.stats-table'));
  await page.keyboard.press('Escape');
  await page.goto(rule);
  assert(await page.isVisible('h3:target'));
}

async function answer(page) {
  // Choose the first valid combination and word, then enter its reading as romaji.
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto('index.html');
  await page.evaluate(() => localStorage.removeItem('conj:settings'));
  await page.reload();
  const reading = await page.evaluate(() => {
    const d = window.DRILL;
    const c = d.engine.allCombos()[0];
    const v = d.items.find(item => d.allows(item, c));
    return wanakana.toRomaji(d.engine.conjugate(v, c).answers[0].r);
  });
  await page.locator('#answer').pressSequentially(reading);
  await page.keyboard.press('Enter');
  assert.equal(await page.textContent('#score'), '1/1');
  await page.keyboard.press('Enter');
  assert(await page.isHidden('#feedback'));
}

async function library(page) {
  await page.goto('gramatica/index.html');
  assert(await page.isHidden('#resume'));
  await page.click('[data-level="N4"]');
  assert(await page.isVisible('a[href="06-conjugacion.html"]'));
  await page.fill('#q', 'particulas');
  assert(await page.isVisible('a[href="02-particulas.html"]'));
  await page.fill('#q', 'だらけ');
  assert(await page.isVisible('#none'));
  await page.click('[data-level="N3"]');
  await page.reload();
  await page.click('#topics summary');
  assert(await page.isVisible('#topics a[href="#K"]'));
  assert(await page.isHidden('#topics a[href="#A"]'));
  await page.click('#topics summary');
  assert.equal(await page.inputValue('#q'), 'だらけ');
  await page.click('a[href="62-remate-n3.html"]');
  await page.click('.save');
  await page.selectOption('select', { index: 4 });
  assert(await page.isVisible('.term:target'));
  await page.click('.gnav a');
  await page.locator('#resume').waitFor();
  await page.click('#saved');
  assert.equal(await page.textContent('#count'), '1 ficha');
  await page.click('.save:visible');
  assert(await page.isVisible('#none'));
  await page.click('#clear');
  assert(await page.isHidden('#none'));
  await page.click('#theme');
  await page.click('#resume');
  await page.waitForLoadState('domcontentloaded');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({
      baseURL: process.argv[2] || 'http://127.0.0.1:8000/',
      viewport: { width: 375, height: 812 }, colorScheme: 'light',
    });
    const errors = [];
    page.on('pageerror', err => errors.push(err));
    await page.route('https://fonts.**', route => route.abort());
    page.setDefaultTimeout(4000);
    await drill(page, 'index.html');
    await drill(page, 'adjetivos.html');
    await library(page);
    await answer(page);
    assert.deepEqual(errors, []);
    console.log('Drills, settings, retry filters, history, references and grammar navigation OK');
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
