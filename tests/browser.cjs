// Run with Node, Playwright and its Chromium (or set CHROMIUM_PATH).
// All navigation is fulfilled locally, in a disposable browser profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

// preview.command also supports another locally installed testing build on macOS.
function browserPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  if (process.platform !== 'darwin' || fs.existsSync(chromium.executablePath())) return undefined;
  const cache = path.join(require('node:os').homedir(), 'Library/Caches/ms-playwright');
  if (!fs.existsSync(cache)) return undefined;
  return fs.readdirSync(cache).filter(name => /^chromium-\d+$/.test(name))
    .sort((a,b) => Number(b.slice(9)) - Number(a.slice(9)))
    .map(name => path.join(cache, name, process.arch === 'arm64' ? 'chrome-mac-arm64' : 'chrome-mac-x64',
      'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'))
    .find(file => fs.existsSync(file));
}

const extension = path.resolve(__dirname, '../extension');
const html = fs.readFileSync(path.join(__dirname, 'fixture.html'), 'utf8');
const url = 'https://chatgpt.com/c/9308a578-d2e7-477e-a2ea-685a1d094a77';
const otherUrl = 'https://chatgpt.com/c/7c996d70-2f2b-40a9-b52e-33e9d60b1657';
const guestUrl = 'https://chatgpt.com/uc/test-guest-reader';

async function eventually(check, description) {
  const end = Date.now() + 4500;
  do {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() < end);
  assert.fail(description);
}

async function run(page) {
  page.setDefaultTimeout(8500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const root = page.locator('#turndeck-root');
  const entry = root.locator('.entry');
  const turns = root.locator('[data-td-turn]');
  const panel = root.locator('aside');
  const drafts = root.locator('textarea');
  const buttons = root.locator('[data-td-send]');
  const scroll = page.locator('#scroll');
  const answer = i => page.locator('[data-turn=assistant] .markdown').nth(i);
  const sent = () => page.evaluate(() => window.fixture.sent);
  async function enable() {
    await require('./enter.cjs')(entry);
    await turns.nth(2).waitFor();
  }
  async function menu(action) {
    await root.locator('.more').click();
    await root.locator(action + ':visible').click();
  }
  async function checkLayout() {
    // viewport units can change before the resize event. Sample the three
    // edges atomically on the first frame, never across different frames.
    const [sidebar,pane,reading]=await panel.evaluate(p=>new Promise(done=>requestAnimationFrame(()=>{
      const elements=[document.querySelector('#ds-sidebar'),p,document.querySelector('[data-turn=assistant] .markdown')];
      done(elements.map(node=>node.getBoundingClientRect().toJSON()));
    })));
    assert.ok(pane.x >= sidebar.x + sidebar.width - 1 && pane.x + pane.width <= reading.x + 1,
      'Questions belong between native navigation and the answer');
    assert.ok(reading.width >= 420, 'The answer should still have room for a readable column');
    return pane;
  }
  async function readAt(y) {
    await scroll.evaluate((node, value) => { node.scrollTop = value }, y);
    await eventually(async () => Math.abs(await scroll.evaluate(n => n.scrollTop) - y) < 3,
      'Answer should be scrollable');
    await page.waitForTimeout(250);
  }
  async function checkPosition(y) {
    await eventually(async () => Math.abs(await scroll.evaluate(n => n.scrollTop) - y) < 5,
      'Reading position changed unexpectedly');
  }

  await page.goto(url);
  await enable();
  assert.equal(await panel.locator('header:visible').count(), 0, 'No persistent branding or toolbar');
  await drafts.first().waitFor();
  assert.ok(await root.locator('.draft').first().evaluate(row=>{
    const text=row.querySelector('textarea').getBoundingClientRect();
    const action=row.querySelector('.send').getBoundingClientRect();
    return text.height>=24 && action.top>=text.bottom && action.bottom<=innerHeight;
  }), 'An idle composer needs a full writing area and reachable actions');
  const add=root.locator('[data-td-add]');
  assert.ok(await add.isHidden(),'The empty editor needs only its own attachment and send controls');
  assert.ok(await root.locator('.draft .attach').isVisible());
  assert.equal(await turns.count(), 3);
  await turns.nth(0).click();
  await answer(0).waitFor();
  await answer(1).waitFor({ state: 'hidden' });
  await page.locator('#original-action').click();
  assert.equal(await page.evaluate(() => window.fixture.actions), 1);
  await readAt(412);
  const initial = await checkLayout();
  await page.locator('#ds-sidebar').evaluate(el => {el.style.position='fixed';el.style.height='100vh'});
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await checkLayout();
  await page.locator('#ds-sidebar').evaluate(el => el.removeAttribute('style'));
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.locator('#nav-toggle').click();
  await eventually(async () => (await panel.boundingBox()).x < initial.x - 70, 'Follow the native sidebar');
  await checkLayout();
  await page.locator('#nav-toggle').click();
  await eventually(async () => Math.abs((await panel.boundingBox()).x - initial.x) < 2, 'Restore the sidebar');
  const handle = root.locator('.resize-handle');
  const edge = await handle.boundingBox();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + 55, edge.y + edge.height / 2, {steps: 6});
  await page.mouse.up();
  await eventually(async () => (await panel.boundingBox()).width > initial.width + 24, 'Drag to widen');
  await checkLayout();
  await handle.dblclick();
  await eventually(async () => Math.abs((await panel.boundingBox()).width - initial.width) < 2, 'Reset width');
  const restored = await checkLayout();
  const readingX = (await answer(0).boundingBox()).x;
  const anchor=await page.evaluateHandle(()=>{
    const box=document.querySelector('#scroll').getBoundingClientRect();
    return document.caretRangeFromPoint(box.left+box.width*.46,box.top+72);
  });
  const line=await anchor.evaluate(r=>r.getBoundingClientRect().top);
  await page.setViewportSize({width: 1024, height: 720});
  await eventually(async () => (await panel.boundingBox()).height < restored.height - 100, 'Fit resized viewport');
  await checkLayout();
  await eventually(async()=>Math.abs(await anchor.evaluate(r=>r.getBoundingClientRect().top)-line)<3,
    'Resizing should hold the same line of text in place');
  await anchor.dispose();
  await page.setViewportSize({width: 1440, height: 900});
  await eventually(async () => Math.abs((await answer(0).boundingBox()).x - readingX) < 2, 'No cumulative inset');
  assert.ok(Math.abs((await checkLayout()).x - initial.x) < 2);
  await checkPosition(412);
  console.log('PASS · compact composer, left panel, native sidebar toggle and resizing');
  const expand = root.locator('button[data-td-expand]:visible');
  const longText = turns.nth(1).locator('span').first();
  const lines = () => longText.evaluate(el =>
    Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  await expand.first().waitFor();
  assert.equal(await expand.count(), 1, 'Only the long question should offer expansion');
  assert.equal(await lines(), 3);
  await expand.click();
  await eventually(async () => await lines() > 3, 'Expand should reveal the rest of the question');
  assert.equal(await turns.first().getAttribute('aria-current'), 'true');
  await checkPosition(412);
  await expand.click();
  await eventually(async () => await lines() === 3, 'Collapse should restore three lines');
  await checkPosition(412);
  await turns.nth(1).click();
  await answer(1).waitFor();
  await answer(0).waitFor({ state: 'hidden' });
  assert.equal(await lines(), 3, 'Selection should not expand a question automatically');
  console.log('PASS · native layout, three-line questions and independent expansion');
  await readAt(196);
  await turns.nth(0).click();
  await checkPosition(412);
  await turns.nth(1).click();
  await checkPosition(196);
  console.log('PASS · per-turn visibility, original actions and independent reading positions');

  const first = '试着换一个例子。';
  const second = '请解释瑞利散射。';
  await drafts.first().fill(first);
  await menu('.search-action');
  const query = root.locator('.search input');
  await query.fill('尘埃');
  assert.equal(await root.locator('nav .turn:visible').count(),3);
  assert.ok((await longText.innerText()).startsWith('那日落'));
  await query.press('Enter');
  const hit = root.locator('nav mark.current');
  await hit.waitFor();
  const hitY=(await hit.boundingBox()).y;
  const hitCard=await turns.nth(1).boundingBox();
  assert.ok(hitY>=hitCard.y && hitY<hitCard.y+hitCard.height, 'An explicit hit must be readable');
  if(await expand.getAttribute('aria-expanded')==='true')await expand.click();
  await query.fill('月球');
  const matches = root.locator('nav .turn.matched');
  assert.equal(await matches.count(),1);
  assert.equal(await matches.locator('mark').first().textContent(), '月球');
  await query.fill('[没有匹配的提问]*');
  await root.locator('.empty').waitFor();
  assert.equal(await matches.count(),0);
  assert.equal(await turns.count(),3);
  await checkPosition(196);
  await answer(1).waitFor();
  await query.press('Escape');
  await query.waitFor({state: 'hidden'});
  await answer(1).waitFor();
  await turns.nth(1).waitFor();
  await menu('.search-action');
  await query.fill('月球');
  await query.press('Enter');
  await answer(2).waitFor();
  assert.equal(await query.inputValue(),'月球');
  await query.press('Escape');
  await query.waitFor({state:'hidden'});
  assert.equal(await root.locator('nav mark').count(), 0);
  await turns.nth(1).click();
  await checkPosition(196);
  await menu('.search-action');
  await query.fill('日落');
  await root.locator('.clear-search').click();
  await eventually(async () => await matches.count() === 0&&await turns.count()===3, 'Closing search clears only matches');
  await menu('.collapse-action');
  await root.locator('.restore').waitFor();
  assert.equal(await turns.first().isVisible(), false);
  await answer(1).waitFor();
  await root.locator('.restore').click();
  await turns.nth(1).waitFor();
  await checkPosition(196);
  assert.equal(await drafts.first().inputValue(), first);
  console.log('PASS · in-place search and hiding the question rail preserve the selected answer, draft and reading position');

  await add.click();
  await drafts.nth(1).fill(second);
  await drafts.first().click();
  assert.equal(await root.locator('textarea:visible').count(),2);
  await drafts.nth(1).click();
  assert.deepEqual(await drafts.evaluateAll(ns => ns.map(n => n.value)), [first, second]);
  await checkPosition(196);
  await root.locator('.tools').nth(1).hover();
  await root.locator('.remove').nth(1).click();
  assert.deepEqual(await drafts.evaluateAll(ns => ns.map(n => n.value)), [first]);
  await root.locator('.undo').click();
  await root.locator('[data-td-add]').click();
  await drafts.nth(2).fill('临时草稿');
  await root.locator('.tools').nth(1).hover();
  await root.locator('.remove').nth(1).click();
  await root.locator('.undo').click();
  await drafts.nth(1).waitFor();
  assert.equal(await drafts.nth(1).inputValue(), second);
  assert.ok(await drafts.nth(1).evaluate(el => el.getRootNode().activeElement === el));
  await root.locator('.tools').nth(2).hover();
  await root.locator('.remove').nth(2).click();
  await turns.nth(0).click();
  assert.deepEqual(await drafts.evaluateAll(ns => ns.map(n => n.value)), [first, second]);
  assert.deepEqual(await sent(), []);
  await page.waitForTimeout(500);
  await page.reload();
  await enable();
  await eventually(async () => (await drafts.evaluateAll(ns => ns.map(n => n.value))).join('|')
    === [first, second].join('|'), 'Expected both drafts after reload');
  console.log('PASS · two drafts, undo removal, manual submission only, reload recovery');

  await turns.nth(0).click();
  await readAt(325);
  await buttons.nth(1).evaluate(b => b.click());
  await page.waitForTimeout(200);
  assert.deepEqual(await sent(), [], 'Scripted clicks must not submit a draft');
  await buttons.nth(1).click();
  await eventually(async () => (await sent()).length === 1, 'Selected draft was not submitted');
  assert.deepEqual(await sent(), [second]);
  await turns.nth(3).waitFor();
  await answer(0).waitFor();
  await checkPosition(325);
  await eventually(async () => (await drafts.first().inputValue()) === first,
    'Unsent draft lost');
  await drafts.first().fill(first + ' 用中文。');
  await buttons.first().evaluate(b => b.click());
  await page.waitForTimeout(200);
  assert.deepEqual(await sent(), [second]);
  assert.equal(await page.evaluate(() => window.fixture.pending), true,
    'Attempted send during generation should not click the native Stop button');
  await page.evaluate(() => window.fixture.finish());
  await page.waitForTimeout(500);
  assert.deepEqual(await sent(), [second], 'Must not automatically send pending drafts');
  await buttons.first().click();
  await eventually(async () => (await sent()).length === 2, 'Second manual send failed');
  assert.deepEqual(await sent(), [second, first + ' 用中文。']);
  await page.evaluate(() => window.fixture.finish());
  await turns.nth(4).waitFor();
  await eventually(async () => (await drafts.first().inputValue()) === '', 'Submitted draft was not cleared');
  console.log('PASS · pick any draft, prevent concurrent sends, preserve reading while streaming');

  await turns.nth(1).click();
  await readAt(450);
  const passage=answer(1).locator('p').nth(5);
  const originalY=(await passage.boundingBox()).y;
  await menu('[data-td-toggle]');
  assert.ok(Math.abs((await passage.boundingBox()).y-originalY)<4,'Returning to the full conversation lost the selected passage');
  await eventually(async () => (await page.locator('[data-turn]:visible').count()) === 10,
    'Expected all original turns after disabling');
  await page.locator('#prompt-textarea').waitFor();
  await page.locator('#original-action').click();
  assert.equal(await page.evaluate(() => window.fixture.actions), 1); // reload reset the page counter
  const native = page.locator('#prompt-textarea');
  await native.fill('我在原输入框写的文字');
  await enable();
  await drafts.first().fill('草稿中的文字');
  assert.ok(await buttons.first().isDisabled(),'Block before clicking when the native composer has text');
  await root.locator('.composer-note:enabled').waitFor();
  await drafts.first().press('Enter');
  assert.equal(await native.innerText(), '我在原输入框写的文字');
  assert.equal(await drafts.first().inputValue(), '草稿中的文字');
  await drafts.first().dispatchEvent('keydown', {key:'Enter',isComposing:true});
  assert.equal((await sent()).length, 2);
  await menu('.return-action');
  await native.waitFor();
  assert.equal(await native.evaluate(el=>document.activeElement===el),false,'Leaving the reader must not target the native draft');
  assert.equal(await native.innerText(), '我在原输入框写的文字');
  await native.fill('');
  await enable();
  await drafts.first().press('End');
  await drafts.first().press('Shift+Enter');
  await drafts.first().pressSequentially('abc');
  assert.equal(await drafts.first().inputValue(), '草稿中的文字\nabc');
  await drafts.first().dispatchEvent('keydown', {key:'Enter',isComposing:true});
  await native.evaluate(el => el.closest('form').insertAdjacentHTML('afterbegin',
    '<div data-composer-attachment>fixture.txt</div>'));
  await eventually(async()=>await buttons.first().isDisabled(),'An independent upload should disable Send immediately');
  await drafts.first().press('Enter');
  await page.waitForTimeout(200);
  assert.equal((await sent()).length, 2);
  assert.equal((await native.innerText()).trim(), '', 'A pending attachment must block insertion');
  await page.locator('[data-composer-attachment]').evaluate(el => el.remove());
  console.log('PASS · native draft and attachment safety, multiline input and IME confirmation');

  const background = () => panel.evaluate(el => getComputedStyle(el).backgroundColor);
  const light = await background();
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await eventually(async () => await background() !== light, 'Reader should follow the native dark theme');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await eventually(async () => await background() === light, 'Reader should return to the light theme');
  await turns.first().click();
  await readAt(220);
  await page.setViewportSize({ width: 620, height: 780 });
  await panel.waitFor({state:'hidden'});
  const pick = root.locator('.mobile-bar .pick');
  await pick.waitFor();
  await answer(0).waitFor();
  assert.equal(await entry.isVisible(), false);
  assert.ok(await scroll.evaluate(el => el.scrollTop > 0));
  await pick.click();
  await panel.waitFor();
  await turns.nth(1).click();
  await panel.waitFor({state: 'hidden'});
  await answer(1).waitFor();
  await root.locator('.mobile-bar .pencil').click();
  await panel.waitFor();
  await eventually(async () => drafts.first().evaluate(el => el.getRootNode().activeElement === el),
    'Opening the bottom editor should place the caret in the draft');
  assert.equal(await drafts.first().inputValue(), '草稿中的文字\nabc');
  assert.ok(await root.locator('.shade').isHidden());
  assert.ok(await root.locator('nav').isHidden());
  await root.locator('.pencil').click();
  await pick.click();
  await turns.nth(1).click();
  await panel.waitFor({state: 'hidden'});
  await answer(1).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.setViewportSize({width: 1240,height: 780});
  await turns.nth(1).waitFor();
  await answer(1).waitFor();
  assert.equal(await drafts.first().inputValue(), '草稿中的文字\nabc');
  await drafts.first().focus();
  await page.setViewportSize({width: 620, height: 780});
  await pick.waitFor();
  await drafts.first().waitFor();
  assert.ok(await drafts.first().evaluate(el => el.getRootNode().activeElement === el));
  await page.setViewportSize({width: 1240, height: 780});
  await pick.waitFor({state: 'hidden'});
  assert.equal(await drafts.first().inputValue(), '草稿中的文字\nabc');
  console.log('PASS · automatic narrow mode, question drawer and editing focus across resizes');
  await menu('.search-action');
  await query.fill('日落');
  await eventually(async () => await matches.count() === 1, 'Expected an active search');
  await page.evaluate(path=>{
    history.pushState({}, '', path);window.fixture.loadThread();
    document.querySelector('main').append(document.createElement('div'));
  }, otherUrl);
  await panel.waitFor();
  await drafts.first().waitFor();
  assert.equal(await native.count(),1,'Exactly one original composer remains mounted');
  assert.equal(await page.locator('[data-td-form]').count(),1);
  assert.equal(await turns.count(),5,'All questions are present after navigation');
  assert.equal(await matches.count(),0,'A new conversation must not inherit old highlights');
  assert.equal(await query.isVisible(), false);
  assert.equal(await drafts.first().inputValue(), '');
  await drafts.first().fill('另一段对话的草稿');
  await page.goBack();
  await page.evaluate(()=>window.fixture.loadThread());
  await panel.waitFor();
  await drafts.first().waitFor();
  assert.equal(await native.count(),1,'Exactly one original composer remains mounted');
  assert.equal(await page.locator('[data-td-form]').count(),1);
  assert.equal(await drafts.first().inputValue(), '草稿中的文字\nabc');
  await page.goto(otherUrl);
  await drafts.first().waitFor();
  assert.equal(await drafts.first().inputValue(), '另一段对话的草稿');
  console.log('PASS · theme and viewport recovery, per-conversation isolation after navigation and reload');
  // A deep thread must stay put when a reply arrives below the viewport.
  await turns.first().click();
  await page.evaluate(()=>{
    const list=document.querySelector('#thread-list');
    for(let i=4;i<=120;i++) {
      for(const [role,n] of [['user',0],['assistant',1]]) {
        const copy=list.children[n].cloneNode(true);
        copy.dataset.turnId='long-'+i+'-'+role;
        copy.dataset.testid='conversation-turn-long-'+i+'-'+role;
        copy.querySelector('[data-message-author-role]').dataset.messageId=copy.dataset.turnId;
        const question = i===4 ? '这是一段很长的多行提问。\n'.repeat(56) : '第 '+i+' 个问题和一段说明。';
        copy.querySelector(n?'.markdown':'.whitespace-pre-wrap').textContent=n?'合成回答':question;
        list.append(copy);
      }
    }
  });
  await eventually(async()=>await turns.count()===120,'Expected all turns');
  const nav=root.locator('nav');
  await readAt(205);
  const disclosure = root.locator('nav .card').nth(3).locator('[data-td-expand]');
  await disclosure.click();
  assert.ok((await turns.nth(3).boundingBox()).height > (await nav.boundingBox()).height);
  await disclosure.click();
  assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
  assert.equal(await turns.first().getAttribute('aria-current'), 'true');
  await checkPosition(205);
  await nav.evaluate(el=>el.scrollTop=380);
  const listY=await nav.evaluate(el=>el.scrollTop);
  await drafts.first().fill('请逐段说明。\n'.repeat(45));
  await drafts.first().evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
  await drafts.first().pressSequentially('abc');
  assert.ok((await drafts.first().inputValue()).endsWith('abc'));
  await checkPosition(205);
  assert.equal(await nav.evaluate(el=>el.scrollTop),listY);
  const multiline = '第一行文本\n第二行文本\n\n最后一行提问？';
  await drafts.first().fill(multiline);
  await buttons.first().click();
  await eventually(async()=>await turns.count()===121,'No appended question');
  assert.deepEqual(await sent(), [multiline]);
  await checkPosition(205);
  assert.equal(await nav.evaluate(el=>el.scrollTop),listY);
  await page.evaluate(()=>window.fixture.finish());
  await menu('.collapse-action');
  await root.locator('.restore.has-unread').click();
  await root.locator('.newest').waitFor();
  await turns.last().click();
  assert.equal(await turns.last().getAttribute('aria-current'),'true');
  assert.equal(await root.locator('.restore.has-unread').count(), 0);
  await drafts.first().fill('下一条草稿');
  await page.evaluate(()=>document.querySelector('#thread-list section:last-child .markdown').classList.add('result-streaming'));
  await eventually(async()=>await buttons.first().isDisabled(),'Only the streaming class should suffice to lock');
  await page.evaluate(()=>document.querySelector('#thread-list section:last-child .markdown').classList.remove('result-streaming'));
  await eventually(async()=>await buttons.first().isEnabled(),'Should re-enable after the streaming class disappears');
  console.log('PASS · 120-turn navigation, off-screen replies, stream state without a stop button');

  // Focusing an apparently empty native editor can restore its own unsent text.
  await native.evaluate(el => el.addEventListener('focus', () => {
    el.innerText = '下一条草稿';
    el.dispatchEvent(new Event('input', {bubbles:true}));
  }, {once:true}));
  await buttons.first().click();
  await root.locator('.composer-note').waitFor();
  assert.ok(await panel.isVisible());
  assert.equal(await native.innerText(), '下一条草稿');
  assert.deepEqual(await sent(), [multiline], 'Must not send text restored by the site itself');
  assert.equal(await drafts.first().inputValue(), '下一条草稿');

  // Guest pages can use the document instead of a nested scroller and a native textarea.
  await page.goto(guestUrl);
  await enable();
  await turns.first().click();
  const main = page.locator('main[data-td-document]');
  await main.waitFor();
  // A native transition on the conversation container used to leave text behind
  // the sidebar for the first few frames when reopening it.
  await main.evaluate(el => el.style.transition = 'left .3s ease-out');
  await menu('.collapse-action');
  await page.waitForTimeout(360);
  const gaps = await root.locator('.restore').evaluate(async button => {
    const panel = button.getRootNode().querySelector('aside');
    const answer = document.querySelector('main');
    button.click();
    const gaps = [];
    for (let i=0; i<8; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      gaps.push(answer.getBoundingClientRect().left - panel.getBoundingClientRect().right);
    }
    return gaps;
  });
  assert.ok(gaps.every(n=>Math.abs(n)<2), 'Overlapping columns on restore: '+gaps.join(','));
  console.log('PASS · panel and answer align from the first frame');
  await main.evaluate(el => el.scrollTop = 263);
  assert.equal(await drafts.first().inputValue(), '');
  await drafts.first().fill(multiline);
  await drafts.first().press('Enter');
  await eventually(async () => await turns.count() === 4, 'Guest composer did not submit');
  await page.evaluate(() => window.fixture.finish());
  await eventually(async () => await drafts.first().inputValue() === '', 'Guest draft was not cleared');
  assert.deepEqual(await sent(), [multiline]);
  assert.equal(await main.evaluate(el => el.scrollTop), 263);
  await turns.first().click();
  await page.setViewportSize({width: 620, height: 780});
  await root.locator('.mobile-bar .pick.has-unread').waitFor();
  await pick.click();
  await turns.last().click();
  await panel.waitFor({state: 'hidden'});
  assert.equal(await root.locator('.pick.has-unread').count(), 0);
  await menu('[data-td-toggle]');
  await page.locator('#mobile-composer-prompt').waitFor();
  assert.equal(await page.locator('[data-td-document],[data-td-hidden],[data-td-form]').count(), 0);
  console.log('PASS · native textarea, multiline guest send, unread indicator and document layout');
  assert.deepEqual(errors, []);
  console.log('PASS · restore original conversation and native composer');
}

(async () => {
  assert.ok(fs.existsSync(path.join(extension, 'manifest.json')), 'Missing extension/manifest.json');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: browserPath(),
    headless: true, locale: 'zh-CN', viewport: { width: 1440, height: 900 },
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
  });
  try {
    await context.route('**/*', route => [url, otherUrl, guestUrl].includes(route.request().url())
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.abort());
    await require('./session.cjs')();
    await run(context.pages()[0] || await context.newPage());
    const worker=context.serviceWorkers()[0];
    assert.ok(worker,'This suite requires the installed browser extension');
    const recovery=await context.newPage();
    try { await require('./recovery.cjs')(recovery,url,worker,assert,eventually); }
    finally { await recovery.close(); }
    for(const name of ['retry-owner','focus-send','quote-recovery','history-target','viewport','destination','continuous','verbatim','quote-integrity','shared','temporary','transfer','delivery','parallel','native-return','reading','orient','question-surface','find-reading','editing','complex','shell','interaction','preference','local','quotes','materials','attachment-guard','boundaries','lifetime','history','waiting','sending','ack','pairing','layout','draft-edge','card-edge','stream-edge','navigation','appearance','theme-motion','resize-motion','deep-list','continuity','focus-rail','composition','precision','dictation','desktop-input']){
      // Each independent scenario starts in the ordinary ChatGPT view.
      await context.serviceWorkers()[0].evaluate(()=>chrome.storage.local.remove('split'));
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      try { await require('./'+name+'.cjs')(page, url, otherUrl, assert, eventually); console.log('CHECKED · '+name); }
      finally { await page.close(); }
    }
  } finally {
    await context.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
