// Exercise a loaded native image and a submission with no website acknowledgement.
module.exports = async (p,url,otherUrl,assert,eventually) => {
  await p.setViewportSize({width:1280,height:800});
  await p.goto(url);
  const root=p.locator('#turndeck-root'),nav=root.locator('nav'),panel=root.locator('aside');
  const q=root.locator('.turn'),edit=root.locator('textarea').first(),more=root.locator('.more');
  await root.locator('.entry').click();await q.first().click();
  const scroll=p.locator('#scroll');
  await scroll.evaluate(el=>el.scrollTop=700);await p.waitForTimeout(280);
  const marker=p.locator('section:nth-child(2) p').nth(9);
  const y=async()=>Math.round((await marker.boundingBox()).y),start=await y();
  await p.evaluate(()=>{let im=document.createElement('img');im.style.display='block';im.src='data:image/svg+xml,'+encodeURIComponent('<svg width="400" height="600" xmlns="http://www.w3.org/2000/svg"/>');document.querySelector('section:nth-child(2) p').before(im)});
  await eventually(async()=>Math.abs(await y()-start)<3&&await scroll.evaluate(el=>el.scrollTop>1250),'Loading an image moved the paragraph');
  await q.nth(1).click();await q.first().click();assert.ok(Math.abs(await y()-start)<3);

  await p.locator('section img').evaluate(el=>el.remove());
  await eventually(async()=>Math.abs(await y()-start)<3,'Collapsing an image displaced the paragraph');
  console.log('PASS · 600px image loading and collapsing above a paragraph, including a question round trip');
  await p.setViewportSize({width:700,height:400});await more.click();await root.locator('.search-action').click();
  await root.locator('.search input').fill('日落');await root.locator('.expand:visible').click();
  const pencil=root.locator('.pencil'),pick=root.locator('.pick');
  for(const height of [400,340,500]){
    await p.setViewportSize({width:700,height});await nav.evaluate(el=>el.scrollTop=45);await p.waitForTimeout(200);
    const metrics=await panel.evaluate(el=>{
      const box=sel=>el.querySelector(sel).getBoundingClientRect();
      const nav=box('nav'),line=box('.card.full span'),toggle=box('.card.full .expand');
      return {text:Math.min(toggle.top+7,nav.bottom,line.bottom)-Math.max(nav.top,line.top),button:toggle.bottom<=nav.bottom+2};
    });
    assert.ok(metrics.text>21&&metrics.button);
    assert.ok(await edit.isHidden(),'Question drawer and editor must be separate');
    await root.locator('.dismiss').click();
    if(height===400){
      await pencil.click();await edit.fill('第二十行仍应可读\n'.repeat(20));
      await root.locator('.enlarge').first().click();
    }
    await edit.waitFor();
    const send=await root.locator('.send').first().boundingBox();
    assert.ok(send.y>=0&&send.y+send.height<=height-59,JSON.stringify({height,send}));
    await pick.click();
    assert.equal(await root.locator('.search input').inputValue(),'日落');
  }
  console.log('PASS · short windows preserve search, expanded card, editor and send across drawer changes');
  await root.locator('.dismiss').click();await p.setViewportSize({width:1260,height:760});
  await root.locator('.clear-search').click();await edit.fill('尚未确认的文字');
  await p.evaluate(()=>{document.querySelector('form').onsubmit=e=>{e.preventDefault();document.querySelector('#prompt-textarea').replaceChildren()}});
  await edit.press('Enter');
  await eventually(async()=>(await root.locator('.dock').innerText()).includes('确认'),'Waiting for a receipt');
  assert.match(await root.locator('.dock').innerText(),/确认/);
  await root.locator('.send-notice:not(:empty)').waitFor({timeout:28000});
  assert.equal(await edit.count(),0);
  assert.match(await root.locator('.send-notice').innerText(),/未确认/);
  assert.equal(await root.locator('.send-notice').getAttribute('role'),'status');
  assert.deepEqual(await p.evaluate(()=>window.fixture.sent),[]);
  await root.locator('.entry').click();assert.equal(await edit.inputValue(),'尚未确认的文字');
  console.log('PASS · unacknowledged timeout and visible accessible feedback');
};
