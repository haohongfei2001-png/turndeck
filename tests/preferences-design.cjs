'use strict';
// Exercise the standalone design with browser input only. No installed extension or account.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const browserPath = require('../scripts/browser-path.cjs');
const url = pathToFileURL(resolve(__dirname, '../design/preferences/Turndeck-Preferences.html')).href;

async function check(browser, viewport, reducedMotion) {
  const page = await browser.newPage({viewport, reducedMotion, offline:true, serviceWorkers:'block'});
  const errors = [], ui = s => page.locator(s), click = s => ui(s).click();
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) errors.push(r.url()) });
  async function panel(selector) {
    await ui(selector).waitFor();
    const box = await ui('#popover').evaluate(el => [el.offsetWidth, el.offsetHeight, el.scrollWidth]);
    const [w,h,content] = box;
    assert(w <= Math.min(800,viewport.width) && h <= 600 && content <= w+1, selector+' overflow '+box);
    if (reducedMotion === 'reduce') {
      const loops = await page.evaluate(() => document.getAnimations().some(a =>
        a.playState === 'running' && a.effect?.getComputedTiming().endTime === Infinity));
      assert(!loops, selector+' keeps animating');
    }
  }
  try {
    await page.goto(url);
    await panel('#toSettings');
    const initial = await ui('#percent').innerText();
    await click('#larger');
    const adjusted = await ui('#percent').innerText();
    assert.notEqual(adjusted, initial);
    await click('#more');
    await panel('#noStore');
    await click('#noStore');
    await click('#toSettings');
    await click('#adjust');
    assert.equal(await ui('#pref-percent').innerText(), initial, 'local zoom changed defaults');
    assert.equal(await ui('[data-key="after"]').count(), 0, 'obsolete follow-on-send control');
    await click('#back');
    await click('#icon');
    assert.equal(await ui('#percent').innerText(), adjusted);
    await click('#more');
    assert(await ui('#noStore').isChecked(), 'chat privacy exception lost');
    await click('#icon');

    // Leave an active text selection, handle a different conversation and type without refocusing.
    if (!await ui('#questions').isVisible()) await click('#unfold');
    await click('#newDraft');
    const drafts = ui('#boxes textarea'), first = await drafts.first().inputValue();
    await drafts.nth(1).fill('草稿AB');
    await page.keyboard.press('Shift+ArrowLeft');
    await click('#icon');
    await click('#popover .ask [data-uid]');
    await ui('[data-confirm]:visible').first().waitFor();
    await click('#resume');
    await drafts.nth(1).waitFor();
    await page.keyboard.type('C');
    assert.equal(await drafts.nth(1).inputValue(), '草稿AC', 'focus or selection lost');
    assert.equal(await drafts.first().inputValue(), first);

    // Keep one answer for later, finish two more, then subscribe only to the running turn.
    await page.reload();
    await click('#icon');
    const later = ui('#reader [data-later]');
    const saved = await later.getAttribute('data-later');
    await later.click();
    for (let i=0; i<4; i++) await click('#resolve');
    await click('#icon');
    await panel('#popover [data-group]');
    assert.equal(await ui('#popover [data-ring]').count(), 0, 'ambiguous group bell');
    await click('#popover [data-group]');
    await panel('#readAll');
    const bell = ui('#popover [data-ring]'), target = await bell.getAttribute('data-ring');
    await bell.click();
    assert.equal(await bell.getAttribute('aria-pressed'), 'true');
    await click('#readAll');
    await panel('#undoRead');
    assert.deepEqual(await ui('#popover [data-seen]').evaluateAll(xs => xs.map(x => x.dataset.seen)), [saved]);
    assert.equal(await bell.getAttribute('data-ring'), target);
    await click('#undoRead');
    assert.equal(await ui('#popover [data-seen]').count(), 3);
    await click('#icon');
    await click('#resolve');
    await click('#jump');
    assert.equal(await later.getAttribute('data-later'), target, 'notification opened another turn');
    assert.deepEqual(errors, []);
    console.log('PASS · preferences design', viewport.width, reducedMotion);
  } finally { await page.close() }
}

(async () => {
  const browser = await chromium.launch({headless:true,executablePath:browserPath()});
  try {
    for (const viewport of [{width:1280,height:850},{width:320,height:692}]) {
      for (const mode of ['no-preference','reduce']) await check(browser, viewport, mode);
    }
  } finally { await browser.close() }
})().catch(e => { console.error(e); process.exitCode=1 });
