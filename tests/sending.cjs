// Local synthetic messages only. The parent context intercepts all requests.
module.exports = async (page, url, otherUrl, assert, eventually) => {
  const context = page.context();
  const tab = await context.newPage();
  const root = tab.locator('#turndeck-root');
  const draft = root.locator('textarea').first();
  const entry = root.locator('.entry');
  const send = root.locator('[data-td-send]').first();
  const code = 'while True:\n    break';
  const count = () => tab.evaluate(() => window.fixture.sent.length);
  const native = tab.locator('#prompt-textarea');
  const errors = [];
  tab.on('pageerror', e => errors.push(e.message));
  try {
    await tab.setViewportSize({width:1280, height:800});
    await tab.goto(url);
    await require('./enter.cjs')(entry);
    await draft.fill(code);
    await context.setOffline(true);
    try {
      await eventually(async () => !(await tab.evaluate(() => navigator.onLine)), 'Offline simulation');
      await draft.press('Enter');
      await root.locator('.status:not(:empty)').waitFor({timeout:3000});
      assert.equal((await native.innerText()).trim(), '');
      assert.equal(await count(), 0);
    } finally { await context.setOffline(false); }
    await eventually(async () => tab.evaluate(() => navigator.onLine), 'Reconnect');
    await eventually(async () => await root.locator('.status').textContent() === '', 'Clear stale offline notice');
    assert.equal(await count(), 0, 'Reconnecting should not retry a draft');
    await tab.evaluate(() => {
      const b = document.querySelector('form button');
      b.removeAttribute('data-testid');
      b.dataset.composerSubmit = '';
      b.dataset.sendLabel = '发送消息';
      b.ariaLabel = '打开语音模式';
    });
    await send.click();
    await root.locator('.composer-note').waitFor({timeout:5000});
    assert.equal(await count(), 0, 'Do not press an unrelated native control');
    assert.equal(await draft.inputValue(),code);
    await root.locator('.more').click();await root.locator('.return-action').click();
    await entry.waitFor();await native.fill('');
    await tab.evaluate(() => {
      const form = document.querySelector('form');
      const b = form.querySelector('button');
      b.ariaLabel = b.dataset.sendLabel;
      window.fixture.restore = () => { form.onsubmit = window.fixture.normal; };
      window.fixture.normal = form.onsubmit;
      form.onsubmit = event => {
        event.preventDefault();
        const editor = document.querySelector('#prompt-textarea');
        const question = editor.innerText;
        window.fixture.sent.push(question);
        editor.replaceChildren();
        const list = document.querySelector('#thread-list');
        const append = (id, text, top=false) => {
          const copy = list.querySelector('[data-turn="user"]').cloneNode(true);
          copy.dataset.turnId = id;
          copy.dataset.testid = 'conversation-turn-'+id;
          copy.querySelector('[data-message-id]').dataset.messageId = id;
          copy.querySelector('.whitespace-pre-wrap').textContent = text;
          if (top) list.prepend(copy);
          else list.append(copy);
          return copy;
        };
        append('old', question, true);
        const echo = append('changed', question.replace('    ', ''));
        const answer = list.querySelector('[data-turn="assistant"]').cloneNode(true);
        answer.dataset.turnId = 'delayed-answer';
        answer.dataset.testid = 'conversation-turn-delayed';
        answer.querySelector('[data-message-id]').dataset.messageId = 'delayed-answer';
        list.append(answer);
        window.fixture.late = () => { echo.querySelector('.whitespace-pre-wrap').textContent = question; };
      };
    });
    await require('./enter.cjs')(entry);
    assert.equal(await draft.inputValue(),code);
    await draft.press('Enter');
    await eventually(async () => await count() === 1, 'Send via the native label');
    await root.locator('.turn').nth(4).waitFor();
    await tab.waitForTimeout(220);
    assert.equal(await draft.inputValue(), code, 'History and whitespace-altered echoes must not clear a draft');
    assert.ok(await send.isDisabled());
    await require('./enter.cjs').leave(root);
    await root.locator('.send-notice:not(:empty)').waitFor({timeout:3000});
    // A mismatched echo already invalidated the receipt. Leaving the
    // reader must immediately wake the owner, even without that receipt.
    assert.equal(await tab.evaluate(async()=> (await navigator.locks.query()).held
      .some(lock=>lock.name.startsWith('turndeck:send:'))),false,'Idle sender still owns this chat');
    await tab.evaluate(() => { window.fixture.late(); window.fixture.restore(); });
    await require('./enter.cjs')(entry);
    await draft.press('Enter');
    await root.locator('.check-delivery').waitFor({timeout:3000});
    assert.equal(await count(), 1, 'No blind resend after an unconfirmed click');
    await draft.fill('另一份追问');
    await draft.press('Enter');
    await eventually(async () => await count() === 2, 'A different question can still be sent');
    await eventually(async () => await draft.inputValue() === '', 'Clear only the confirmed draft');
    assert.deepEqual(await tab.evaluate(() => window.fixture.sent), [code, '另一份追问']);
    await tab.evaluate(() => {
      window.fixture.finish();
      document.querySelector('form button').ariaLabel = '发送消息';
      document.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const editor = document.querySelector('#prompt-textarea');
        window.fixture.sent.push(editor.innerText);
        editor.replaceChildren();
      };
    });
    await draft.fill('切换前的待确认问题');
    await send.click();
    await eventually(async () => await count() === 3, 'One native click before navigation');
    await tab.evaluate(path => {
      history.pushState({}, '', path);window.fixture.loadThread();
      document.querySelector('main').append(document.createElement('div'));
    }, otherUrl);
    await require('./enter.cjs')(entry);
    await draft.fill('新对话未发送');
    await tab.evaluate(() => {
      const list = document.querySelector('#thread-list');
      const late = list.querySelector('[data-turn="user"]').cloneNode(true);
      late.dataset.turnId = 'late';
      late.dataset.testid = 'conversation-turn-late';
      late.querySelector('[data-message-id]').dataset.messageId = 'late';
      late.querySelector('.whitespace-pre-wrap').textContent = '切换前的待确认问题';
      list.append(late);
    });
    await tab.waitForTimeout(200);
    assert.equal(await draft.inputValue(), '新对话未发送');
    await tab.goBack();
    await tab.evaluate(()=>window.fixture.loadThread());
    await require('./enter.cjs')(entry);
    await eventually(async () => await draft.inputValue() === '切换前的待确认问题', 'Retain the original draft');
    assert.equal(await count(), 3, 'No automatic retry on history navigation');
    await tab.reload();await require('./enter.cjs')(entry);
    await eventually(async () => await draft.inputValue() === "切换前的待确认问题", "An uncertain draft must survive a reload");
    await draft.press("Enter");
    await root.locator(".check-delivery").waitFor({timeout:3000});
    assert.equal(await count(),0,"Do not resend silently on reload");
    assert.deepEqual(errors, []);
    console.log('PASS · offline, voice control, same-text history, code indentation and late acknowledgement');
  } finally { await tab.close(); }
};
