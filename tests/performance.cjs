// Browser-side timing on the local fixture, never a measurement of chatgpt.com.
// Keep latency diagnostics out of the shipped extension and functional suite.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const extension = path.resolve(__dirname, '../extension');
const fixture = fs.readFileSync(path.join(__dirname, 'fixture.html'), 'utf8');
const url = 'https://chatgpt.com/c/9308a578-d2e7-477e-a2ea-685a1d094a77';
const viewport = { width: 1440, height: 900 };
const text = 'a steady typing and streaming test. '.repeat(2);
const rounds = [3, 120, 450];
const percentile = (data, q) => [...data].sort((a,b)=>a-b)[Math.ceil(data.length*q)-1];
const ms = n => Math.round(n*10)/10;
function stats(values) {
  assert.ok(values.length && values.every(v=>Number.isFinite(v) && v>=0), 'Missing or invalid samples');
  return { n: values.length, p50: ms(percentile(values,.5)), p95: ms(percentile(values,.95)),
    max: ms(Math.max(...values)) };
}

// Per-document probes. Use event timestamps rather than timing Playwright round trips.
// The first frame callback with valid geometry is a readiness proxy, NOT a paint timestamp.
function observe() {
  const host = document.querySelector('#turndeck-root');
  const root = host?.shadowRoot;
  const scroll = document.querySelector('#scroll');
  const answers = [...document.querySelectorAll('[data-turn=assistant]')];
  const frame = () => new Promise(requestAnimationFrame);
  const next = async () => { await frame(); await frame(); };
  const result = { switchReady: [], keyReady: [], dragWork: [], errors: [], streamFrames: 0 };
  const check = (ok, reason) => { if (!ok && !result.errors.includes(reason)) result.errors.push(reason); };
  const visible = node => node?.getBoundingClientRect().height > 0;
  const selected = id => {
    const answer = answers[id];
    const rect = answer.getBoundingClientRect(), box = scroll.getBoundingClientRect();
    return root.querySelector('.turn[aria-current=true]')?.dataset.tdTurn === 'turn-'+(2*id+1)
      && answer.hasAttribute('data-td-answer') && rect.top<box.bottom && rect.bottom>box.top
      && document.querySelectorAll('[data-td-answer]').length===1;
  };
  let drag=false, stream=false, keyAt, typed='', previous=0;
  window.addEventListener('click', event=>{
    const button = event.composedPath().find(el=>el.matches?.('.entry,.turn'));
    if (!button) return;
    const start = event.timeStamp;
    if (button.matches('.entry')) {
      requestAnimationFrame(function poll(){
        const time = performance.now()-start;
        if (result.openRead===undefined && selected(0)) result.openRead=performance.now()-start;
        const draft=root.querySelector('textarea');
        if (result.openWrite===undefined && visible(draft) && !draft.disabled && !draft.readOnly)
          result.openWrite=performance.now()-start;
        if ((result.openRead===undefined || result.openWrite===undefined) && time<5000) requestAnimationFrame(poll);
      });
    } else {
      const index=(Number(button.dataset.tdTurn.slice(5))-1)/2;
      const old=previous;
      previous=index;
      requestAnimationFrame(()=>{
        check(index!==old && selected(index) && !visible(answers[old]), 'Wrong answer on first callback');
        result.switchReady.push(performance.now()-start);
      });
    }
  },true);
  window.addEventListener('keydown', e=>{ if(stream) keyAt=e.timeStamp; },true);
  window.addEventListener('input', e=>{
    if (!stream) return;
    const field=e.composedPath()[0], start=keyAt;
    typed+=e.data;
    const expected=typed;
    requestAnimationFrame(()=>{
      const content=field.value ?? field.textContent;
      const present=visible(field);
      result.keyReady.push(performance.now()-start);
      check(present && content.startsWith(expected) && field.getRootNode().activeElement===field, 'Text or focus lost');
      check(Math.abs(scroll.scrollTop-248)<2 && (!root || selected(0)), 'Stream disturbed reading');
    });
  },true);
  // Sample the handler path separately from frame cadence. Browser dispatch includes the extension.
  let start;
  for(const type of ['pointerdown','lostpointercapture']){
    window.addEventListener(type,e=>{
      if(!e.composedPath().some(el=>el.matches?.('.resize-handle')))return;
      const name=type==='pointerdown'?'grabReady':'releaseReady';
      requestAnimationFrame(()=>{
        root.querySelector('aside').getBoundingClientRect();
        result[name]=performance.now()-e.timeStamp;
      });
    },true);
  }
  window.addEventListener('pointermove',()=>{start=performance.now()},true);
  window.addEventListener('pointermove',e=>{
    if(drag && e.buttons===1) result.dragWork.push(performance.now()-start);
  });
  window.bench = {
    result, next,
    async frames(n) {
      const times = [await frame()];
      for(let i=0;i<n;i++) times.push(await frame());
      return times.slice(1).map((v,i)=>v-times[i]);
    },
    async startStream() {
      scroll.scrollTop=248;
      const tail=answers.at(-1).querySelector('.markdown');
      tail.classList.add('result-streaming');
      await next();
      stream=true;
      const node=tail.appendChild(document.createTextNode(''));
      requestAnimationFrame(function update(){
        if (!stream) return;
        node.appendData(' 文字');
        result.streamFrames++;
        requestAnimationFrame(update);
      });
    },
    async stopStream() {
      await next();
      stream=false;
      answers.at(-1).querySelector('.markdown').classList.remove('result-streaming');
      await next();
    },
    async startDrag() {
      const panel=root.querySelector('aside');
      const initial=panel.getBoundingClientRect().width;
      const times=[];
      drag=true;
      result.dragFrames=[];
      result.maxGap=0;
      result.travel=0;
      requestAnimationFrame(function sample(t){
        if(!drag)return;
        const rect=panel.getBoundingClientRect();
        result.travel=Math.max(result.travel,Math.abs(rect.width-initial));
        result.maxGap=Math.max(result.maxGap,Math.abs(scroll.getBoundingClientRect().left-rect.right));
        if(times.length) result.dragFrames.push(t-times.at(-1));
        times.push(t);
        requestAnimationFrame(sample);
      });
    },
    async stopDrag() { await next(); drag=false; }
  };
}

async function exercise(page,count,enabled) {
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(url);
  const root=page.locator('#turndeck-root');
  if(enabled) await root.locator('.entry').waitFor();
  else assert.equal(await root.count(),0);
  await page.evaluate(observe);
  const idle=await page.evaluate(()=>bench.frames(25));
  const period=percentile(idle,.5);
  assert.ok(period>0, 'Invalid frame clock');
  const cadenceOK=period>=4 && period<=18 && percentile(idle,.95)<=period*1.5;
  const output={ fixture: enabled?'split':'no extension', turns:count, idleFrameMs:ms(period),
    cadence:cadenceOK?'diagnostic only':'unstable or throttled — retest' };
  if(enabled) {
    await root.locator('.entry').click();
    await page.waitForFunction(()=>bench.result.openWrite>0 && bench.result.openRead>0);
    assert.equal(await root.locator('.turn').count(),count);
    const targets=await root.locator('.turn').evaluateAll(nodes=>nodes.slice(0,2).map(node=>{
      const r=node.getBoundingClientRect();
      return [r.x+24,r.y+20];
    }));
    for(let i=0;i<40;i++){
      await page.mouse.click(...targets[1-i%2]);
      await page.evaluate(()=>bench.next());
    }
  }
  const field=enabled?root.locator('textarea').first():page.locator('#prompt-textarea');
  await field.click();
  await page.evaluate(()=>bench.startStream());
  await page.keyboard.type(text,{delay:12});
  await page.evaluate(()=>bench.stopStream());
  assert.equal(enabled?await field.inputValue():await field.textContent(),text);
  if(enabled) {
    const edge=await root.locator('.resize-handle').boundingBox();
    const x=edge.x+edge.width/2,y=edge.y+edge.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.evaluate(()=>bench.startDrag());
    // Finish at a new width. Returning to the exact old width hides cleanup costs.
    for(const dx of [96,-48,48])await page.mouse.move(x+dx,y,{steps:24});
    await page.mouse.up();
    await page.evaluate(()=>bench.stopDrag());
    const finalEdge=await root.locator('.resize-handle').boundingBox();
    assert.ok(Math.abs(finalEdge.x-edge.x-48)<2,'Divider did not follow release position');
  }
  const r=await page.evaluate(()=>bench.result);
  assert.deepEqual([...errors,...r.errors],[]);
  assert.ok(r.streamFrames>=10 && r.keyReady.length===text.length,'Incomplete typing / stream');
  output.streamKeyReady=stats(r.keyReady);
  if(enabled){
    assert.equal(r.switchReady.length,40);
    assert.ok(r.travel>=90 && r.dragWork.length>=60 && r.dragFrames.length>0,'Missing drag motion');
    assert.ok(r.maxGap<2,'Reader separated from question rail');
    output.openRead=ms(r.openRead);
    output.openWrite=ms(r.openWrite);
    output.switchReady=stats(r.switchReady);
    assert.ok(r.grabReady>=0 && r.releaseReady>=0,'Missing grab or release');
    output.grabReady=ms(r.grabReady);
    output.releaseReady=ms(r.releaseReady);
    output.dragHandler=stats(r.dragWork);
    output.dragFrames=stats(r.dragFrames);
    output.gapsOver1_5Frames=cadenceOK?r.dragFrames.filter(t=>t>1.5*period).length:null;
    output.seamPx=ms(r.maxGap);
  }
  // A diagnostic overrun is a prompt to inspect the trace. Only comparable runs can qualify.
  if(cadenceOK) {
    const flags=[];
    if(output.streamKeyReady.p95>50)flags.push('typing');
    if(enabled) {
      if(Math.max(output.openRead,output.openWrite)>(count>120?350:200))flags.push('open');
      if(output.switchReady.p95>100)flags.push('switch');
      if(Math.max(output.grabReady,output.releaseReady)>100)flags.push('grab/release');
      if(output.dragHandler.p95>period/2 || output.dragFrames.max>=50 ||
         output.gapsOver1_5Frames>r.dragFrames.length*.01)flags.push('drag');
    }
    output.inspect=flags;
  }
  return output;
}

async function run(enabled) {
  const context=await chromium.launchPersistentContext('',{
    channel:'chromium', executablePath:process.env.CHROMIUM_PATH || undefined,
    headless:true, locale:'zh-CN', viewport,
    args: enabled?['--disable-extensions-except='+extension,'--load-extension='+extension]:[]
  });
  try {
    console.log('Offline fixture,',context.browser()?.version(),viewport,'ms. Readiness proxies only.');
    let count;
    await context.route('**/*',route=>route.request().url()===url ?
      route.fulfill({contentType:'text/html; charset=utf-8',body:fixture.replace('</script>',`
        for(let i=3;i<${count};i++){
          append('user',i%3?'继续 '+i:'原文问题 '+i+' 关于空气散射、波长及观测方向。'.repeat(7));
          append('assistant','回答 '+i+' 真实阅读时应保留原段落。'.repeat(8));
        }</script>`)}):route.abort());
    for(count of rounds) {
      const page=await context.newPage();
      try { console.log(JSON.stringify(await exercise(page,count,enabled))); }
      finally { await page.close(); }
    }
    if(enabled) assert.ok(context.serviceWorkers().some(w=>w.url().startsWith('chrome-extension://')),
      'Full extension required');
  } finally { await context.close(); }
}
(async()=>{await run(false); await run(true)})().catch(e=>{console.error(e); process.exitCode=1});
