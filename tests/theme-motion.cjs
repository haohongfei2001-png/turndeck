// Check intermediate frames too. Both settled themes can pass while the text vanishes mid-switch.
module.exports = async (page,url,otherUrl,assert,eventually) => {
  await page.emulateMedia({colorScheme:'light',reducedMotion:'no-preference'});
  await page.goto(url);
  const root=page.locator('#turndeck-root');
  await root.locator('.entry').click();
  await root.locator('.card:not(.selected) .turn').first().waitFor();
  await page.mouse.move(1,1);
  const frames=await root.evaluate(async host=>{
    const shadow=host.shadowRoot;
    const cards=['.card.selected','.card:not(.selected)'].map(sel=>shadow.querySelector(sel));
    const colors=()=>cards.map(card=>[
      getComputedStyle(card.querySelector('.turn')).color,getComputedStyle(card).backgroundColor
    ]);
    const frame=()=>new Promise(requestAnimationFrame);
    const separate=()=>{
      const rail=shadow.querySelector('aside'),area=rail.getBoundingClientRect();
      const background=getComputedStyle(rail).backgroundColor;
      const bubbles=[...shadow.querySelectorAll('nav .card')];
      return bubbles.length===3&&bubbles.every((card,i)=>{
        const box=card.getBoundingClientRect(),surface=getComputedStyle(card).backgroundColor;
        return surface!==background&&surface!=='rgba(0, 0, 0, 0)'&&box.width>0&&
          box.left>=area.left&&box.right<=area.right&&(!i||box.top>bubbles[i-1].getBoundingClientRect().bottom);
      });
    };
    const light=colors(), lightSeparated=separate(), samples=[];
    // Include immediate reversals and compare against both settled palettes.
    for(const dark of [true,false,true,false,true]){
      document.documentElement.classList.toggle('dark',dark);
      for(let i=0;i<10&&host.hasAttribute('data-dark')!==dark;i++)await frame();
      if(host.hasAttribute('data-dark')!==dark)throw Error('Missed theme change');
      samples.push(colors());
      await frame();
      samples.push(colors());
    }
    const transitions=cards.flatMap(card=>card.getAnimations({subtree:true}))
      .filter(animation=>animation instanceof CSSTransition);
    await Promise.allSettled(transitions.map(animation=>animation.finished));
    return {light,dark:colors(),samples,lightSeparated,darkSeparated:separate()};
  });
  assert.ok(frames.lightSeparated&&frames.darkSeparated,'Every question needs a distinct resting surface and a gap in both themes');
  assert.notDeepEqual(frames.dark,frames.light,'Text and surface must change with the theme');
  frames.samples.forEach((colors,i)=>assert.deepEqual(colors,i%4<2?frames.dark:frames.light,
    'A theme switch must not cross-fade the question and its background'));

  const motion=()=>root.evaluate(host=>{
    const shadow=host.shadowRoot;
    const handle=getComputedStyle(shadow.querySelector('.resize-handle'),'::after');
    const card=getComputedStyle(shadow.querySelector('.card'));
    return [card.transitionDuration,handle.transitionDuration,handle.transitionDelay];
  });
  const normal=await motion();
  assert.notEqual(normal[0],'0s','Normal hover feedback should resume after a theme switch');
  await page.emulateMedia({reducedMotion:'reduce'});
  await eventually(async()=>(await motion()).every(time=>time==='0s'),
    'Reduced motion must include the divider pseudo-element and its delay');
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.deepEqual(await motion(),normal,'Motion preferences should update without reloading');
  console.log('PASS · legible theme reversals, restored hover and reduced divider motion');
};
