// Suppress only the native echo. A click must never be replayed to reconcile it.
module.exports = async (page, url, otherUrl, assert, eventually) => {
  await page.goto(url);
  const root = page.locator('#turndeck-root');
  const entry = root.locator('.entry');
  const drafts = root.locator('.draft textarea');
  const send = root.locator('[data-td-send]').first();
  const values = () => drafts.evaluateAll(nodes => nodes.map(node => node.value));
  const sent = () => page.evaluate(() => window.fixture.sent);
  const question = '为什么白天的天空是蓝色的？'; // same as an existing question
  const other = '请保留这份草稿。';
  await entry.click();
  await drafts.first().fill(question);
  await root.locator('[data-td-add]').click();
  await drafts.last().fill(other);
  await page.evaluate(() => {
    const form = document.querySelector('form');
    const normal = form.onsubmit;
    window.fixture.defer = () => {
      form.onsubmit = event => {
        event.preventDefault();
        const editor = document.querySelector('#prompt-textarea');
        const text = editor.innerText;
        window.fixture.sent.push(text);
        editor.replaceChildren();
        form.onsubmit = normal;
        window.fixture.arrive = () => {
          const list = document.querySelector('#thread-list');
          for (const role of ['user','assistant']) {
            const copy = list.querySelector('[data-turn="'+role+'"]').cloneNode(true);
            const id = 'fresh-'+list.children.length;
            copy.dataset.turnId=id;
            copy.dataset.testid='conversation-turn-'+id;
            copy.querySelector('[data-message-id]').dataset.messageId='msg-'+id;
            copy.querySelector('div div').textContent=role==='user'?text:'实际回答。';
            list.append(copy);
          }
        };
      };
    };
    window.fixture.defer();
  });
  await send.click();
  await eventually(async () => (await sent()).length===1,'Initial click');
  await require('./enter.cjs').leave(root);
  await entry.waitFor();
  await entry.click();
  assert.deepEqual(await values(),[question, other], 'An identical old question is not a receipt');
  await require('./enter.cjs').leave(root);
  await entry.waitFor();
  await page.evaluate(() => window.fixture.arrive());
  await entry.click();
  assert.deepEqual(await values(),[other], 'Only the acknowledged draft should disappear');
  assert.deepEqual(await sent(),[question]);
  for (const n of [2,3]) {
    await drafts.first().fill(question);
    await send.click();
    await eventually(async () => (await sent()).length===n,'Allow an intentional identical question');
    await eventually(async () => await drafts.first().inputValue()==='', 'Normal confirmation');
    await page.evaluate(() => window.fixture.finish());
  }
  await page.evaluate(() => window.fixture.defer());
  await drafts.first().fill('尚未修改');
  await send.click();
  await eventually(async () => (await sent()).length===4, 'Second interrupted send');
  await require('./enter.cjs').leave(root);
  await entry.click();
  await drafts.first().fill('已修改，请保留');
  await page.evaluate(() => window.fixture.arrive());
  await root.locator('.turn').nth(6).waitFor();
  assert.deepEqual(await values(),['已修改，请保留']);
  assert.equal((await sent()).length,4);
  console.log('PASS · late receipt, stale same-text history, manual repeats and edits after re-entry');
};
