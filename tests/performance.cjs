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
  const spikes=values.flatMap((v,i)=>v>=250?[{sample:i+1,ms:ms(v)}]:[]);
  return { n: values.length, p50: ms(percentile(values,.5)), p95: ms(percentile(values,.95)),
    max: ms(Math.max(...values)), ...(spikes.length?{spikes}:{}) };
}

// Use one matched interaction per breakdown. Percentiles of different
// stages need not describe the same click. Duration is browser-rounded.
function presentation({expected,samples}){
  const reported=samples.length;
  const output={expected,reported,observed:reported?stats(samples.map(s=>s.duration)):null};
  if(!reported)return output;
  const sorted=[...samples].sort((a,b)=>a.duration-b.duration);
  function stages({sample,duration,queue,handler}){
    return {sample,total:duration,queue:ms(queue),handler:ms(handler),
      afterApprox:ms(Math.max(0,duration-queue-handler))};
  }
  return {...output,p95Event:stages(sorted[Math.ceil(reported*.95)-1]),worstEvent:stages(sorted.at(-1))};
}

// The renderer cannot time itself out when its frame clock stops.
async function bounded(action, timeout, label) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(action), new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('No result within '+timeout+' ms at '+label())),timeout);
    })]);
  } finally { clearTimeout(timer); }
}

// Preserve isolated stalls even on a throttled clock. No automatic product verdict.
function inspect(output,period) {
  const flags=[];
  for(const [name,limit] of [['streamKeyReady',50],['visibleKeyReady',50],['switchReady',100],
                           ['grabReady',100],['releaseReady',100],['firstDistant',100],['returnReady',100],
                           ['openRead',output.turns>120?350:200],['openWrite',output.turns>120?350:200]]) {
    const value=output[name];
    if(value===undefined)continue;
    const worst=value.max??value;
    if(worst>=250 && worst>limit)flags.push(name+' spike');
    else if(period && (value.p95??value)>limit)flags.push(name);
  }
  for(const [name,{expected,reported,observed}] of Object.entries(output.presentation??{})){
    if(expected!==reported)flags.push(name+' presentation incomplete');
    if(observed?.max>=250)flags.push(name+' presentation spike');
    else if(period&&observed?.p95>50)flags.push(name+' presentation');
  }
  if(output.dragFrames){
    if(output.dragFrames.max>=250)flags.push('frame gap');
    if(period && (output.dragHandler.p95>period/2 || output.dragFrames.max>=50 ||
       output.gapsOver1_5Frames>output.dragFrames.n*.01))flags.push('drag');
  }
  return flags;
}

// Per-document probes. Use event timestamps rather than timing Playwright round trips.
// The first frame callback with valid geometry is a readiness proxy, NOT a paint timestamp.
function observe(split) {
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
  // Event Timing covers the browser's next presentation, unlike the
  // geometry samples. Durations are rounded and events below the reporting
  // threshold may be absent. Never impute zero or mix in synthetic clicks.
  const events=new Map();
  result.presentation={};
  if(PerformanceObserver.supportedEntryTypes.includes('event')){
    new PerformanceObserver(list=>{
      for(const event of list.getEntries()){
        const key=event.name+':'+event.startTime;
        const match=events.get(key);
        if(!match)continue;
        events.delete(key);
        match.record.samples.push({sample:match.sample,duration:event.duration,
          queue:event.processingStart-event.startTime,handler:event.processingEnd-event.processingStart});
      }
    }).observe({type:'event',durationThreshold:16});
  }
  const track=(name,event)=>{
    const record=result.presentation[name]??={expected:0,samples:[]};
    events.set(event.type+':'+event.timeStamp,{record,sample:++record.expected});
  };
  let drag=false, stream=false, keyAt, typed='', previous=0;
  window.addEventListener('click', event=>{
    const button = event.composedPath().find(el=>el.matches?.('.entry,.turn'));
    if (!button || !event.isTrusted) return;
    if(button.matches('.turn')&&result.switchReady.length<40)track('switch',event);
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
      requestAnimationFrame(function observeSwitch(){
        // A callback can run before the extension's own frame callback.
        // Measure how long the previous coherent view lasts, then verify the result.
        if(!selected(index) && selected(old) && performance.now()-start<3000)
          return requestAnimationFrame(observeSwitch);
        check(index!==old && selected(index) && !visible(answers[old]), 'Wrong or missing answer');
        const elapsed=performance.now()-start;
        if(index>1)result.firstDistant=elapsed;
        else if(old>1)result.returnReady=elapsed;
        else result.switchReady.push(elapsed);
      });
    }
  },true);
  window.addEventListener('blur',()=>{if(stream)result.focusLosses++});
  window.addEventListener('keydown', e=>{ if(stream&&e.isTrusted){result.trustedKeys++;keyAt=e.timeStamp;track(previous>1?'typingVisible':'typing',e)} },true);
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
      check(Math.abs(scroll.scrollTop-248)<2 && (split ? selected(previous) : !document.documentElement.hasAttribute('data-td-active') && !document.querySelector('[data-td-answer]')), 'Stream disturbed reading');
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
      typed='';
      result.trustedKeys=result.focusLosses=0;
      result.streamFrames=0;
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
      check(result.streamFrames>0,'No stream updates observed');
      answers.at(-1).querySelector('.markdown').classList.remove('result-streaming');
      await next();
    },
    // Interrupt transitions without the two-frame pause used for latency samples.
    async burst() {
      const rows=root.querySelectorAll('.turn');
      for(const i of [1,2,0,2]) rows[i].click();
      await next();
      check(selected(2), 'Rapid switching ignored the last choice');
      for(const i of [1,0]) rows[i].click();
      await next();
      check(selected(0) && Math.abs(scroll.scrollTop-248)<2, 'Rapid switching lost the last choice or position');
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

async function exercise(page,count,mode,stage) {
  const enabled=mode==='split';
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(url);
  const root=page.locator('#turndeck-root');
  if(mode!=='native')await root.locator('.entry').waitFor();
  else assert.equal(await root.count(),0);
  await page.evaluate(observe,enabled);
  stage('frame clock');
  const idle=await page.evaluate(()=>bench.frames(25));
  const period=percentile(idle,.5);
  const cadenceOK=period>0 && period<=18 && percentile(idle,.95)<=period*1.5;
  const output={ fixture: mode, turns:count, idleFrameMs:ms(period),
    cadence:cadenceOK?'diagnostic only':'unstable or throttled — retest' };
  if(enabled) {
    stage('open reader and draft');
    await root.locator('.entry').click();
    await page.waitForFunction(()=>bench.result.openWrite>0 && bench.result.openRead>0);
    assert.equal(await root.locator('.turn').count(),count);
    const targets=await root.locator('.turn').evaluateAll(nodes=>nodes.slice(0,2).map(node=>{
      const r=node.getBoundingClientRect();
      return [r.x+24,r.y+20];
    }));
    for(let i=0;i<40;i++){
      stage('switch '+(i+1));
      await page.mouse.click(...targets[1-i%2]);
      await page.waitForFunction(n=>bench.result.switchReady.length===n,i+1);
      await page.evaluate(()=>bench.next());
    }
  }
  const field=enabled?root.locator('textarea').first():page.locator('#prompt-textarea');
  async function typeDuringStream() {
    await field.click();
    await page.evaluate(()=>bench.startStream());
    await page.keyboard.type(text,{delay:12});
    await page.evaluate(()=>bench.stopStream());
    const actual=enabled?await field.inputValue():await field.textContent();
    const keys=await page.evaluate(()=>bench.result.keyReady.splice(0));
    if(actual!==text||keys.length!==text.length){
      const state=await field.evaluate(n=>({
        keydowns:bench.result.trustedKeys,blurs:bench.result.focusLosses,
        foreground:document.hasFocus(),target:n===n.getRootNode().activeElement,
        visible:document.visibilityState
      }));
      assert.fail('Incomplete input '+JSON.stringify({expected:text.length,characters:actual?.length,samples:keys.length,...state}));
    }
    return stats(keys);
  }
  stage('streaming while reading the first answer');
  output.streamKeyReady=await typeDuringStream();
  if(enabled) {
    if(count>3) {
      stage('first distant answer and visible stream');
      await root.locator('.turn').last().click();
      await page.waitForFunction(()=>bench.result.firstDistant!==undefined);
      await field.fill('');
      output.visibleKeyReady=await typeDuringStream();
      stage('return from distant answer');
      await root.locator('.turn').first().click();
      await page.waitForFunction(()=>bench.result.returnReady!==undefined);
    }
    stage('rapid reversal');
    await page.evaluate(()=>bench.burst());
    stage('divider press and movement');
    const edge=await root.locator('.resize-handle').boundingBox();
    const x=edge.x+edge.width/2,y=edge.y+edge.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.evaluate(()=>bench.startDrag());
    // Finish at a new width. Returning to the exact old width hides cleanup costs.
    for(const dx of [96,-48,48])await page.mouse.move(x+dx,y,{steps:24});
    stage('divider release');
    await page.mouse.up();
    await page.evaluate(()=>bench.stopDrag());
    const finalEdge=await root.locator('.resize-handle').boundingBox();
    assert.ok(Math.abs(finalEdge.x-edge.x-48)<2,'Divider did not follow release position');
  }
  // Allow the final presentation notification to arrive outside the samples.
  await page.evaluate(()=>bench.next());
  const r=await page.evaluate(()=>bench.result);
  output.presentation=Object.fromEntries(Object.entries(r.presentation).map(([name,record])=>
    [name,presentation(record)]));
  assert.deepEqual([...errors,...r.errors],[]);
  if(enabled){
    assert.equal(r.switchReady.length,40);
    assert.ok(r.travel>=90 && r.dragWork.length>0 && r.dragFrames.length>0,'Incomplete drag samples');
    assert.ok(r.maxGap<2,'Reader separated from question rail');
    output.openRead=ms(r.openRead);
    output.openWrite=ms(r.openWrite);
    output.switchReady=stats(r.switchReady);
    if(count>3){
      output.firstDistant=ms(r.firstDistant);
      output.returnReady=ms(r.returnReady);
    }
    assert.ok(r.grabReady>=0 && r.releaseReady>=0,'Missing grab or release');
    output.grabReady=ms(r.grabReady);
    output.releaseReady=ms(r.releaseReady);
    output.dragHandler=stats(r.dragWork);
    output.dragFrames=stats(r.dragFrames);
    output.gapsOver1_5Frames=cadenceOK?r.dragFrames.filter(t=>t>1.5*period).length:null;
    output.seamPx=ms(r.maxGap);
  }
  output.inspect=inspect(output,cadenceOK?period:null);
  return output;
}

async function run(mode,count) {
  const enabled=mode!=='native';
  const context=await require('./test-window.cjs').launch(chromium,'',{
    channel:'chromium', executablePath:process.env.CHROMIUM_PATH || undefined,
    headless:!process.argv.includes('--visible'), locale:'zh-CN', viewport,
    args: enabled?['--disable-extensions-except='+extension,'--load-extension='+extension]:[]
  });
  try {
    console.log('Offline fixture,',context.browser()?.version(),viewport,'ms. Readiness proxies only.');

    const isWorker=w=>w.url().startsWith('chrome-extension://') && w.url().endsWith('/session.js');
    let loaded=context.serviceWorkers().some(isWorker);
    context.on('serviceworker',w=>{ if(isWorker(w))loaded=true; });
    await context.route('**/*',route=>route.request().url()===url ?
      route.fulfill({contentType:'text/html; charset=utf-8',body:fixture.replace('</script>',`
        for(let i=3;i<${count};i++){
          append('user',i%3?'继续 '+i:'原文问题 '+i+' 关于空气散射、波长及观测方向。'.repeat(7));
          const answer=append('assistant','回答 '+i+' 真实阅读时应保留原段落。'.repeat(8));
          if(i===${count}-1)for(let k=0;k<24;k++){
            const line=document.createElement('p');
            line.textContent='远处的长回答 '+k+' 保持当前阅读位置。'.repeat(5);
            answer.append(line);
          }
        }</script>`)}):route.abort());
    {
      // A fresh profile isolates cached preferences and the previous workload.
      const page=await bounded(()=>context.newPage(),15000,()=> 'new page');
      let phase='load fixture';
      try {
        const record=await bounded(()=>exercise(page,count,mode,name=>{phase=name}),90000,()=>phase);
        console.log(JSON.stringify(record));
      } catch(error) {
        console.error(JSON.stringify({turns:count,fixture:mode,enabled,phase,incomplete:error.message}));
        process.exitCode=1;
      } finally { await bounded(()=>page.close(),5000,()=> 'page cleanup'); }
    }
    if(enabled) assert.ok(loaded,'Full extension required');
  } finally { await bounded(()=>context.close(),10000,()=> 'profile cleanup'); }
}
module.exports={stats,inspect,bounded,presentation};
if(require.main===module) (async()=>{const modes=['native','installed','split'];
  for(const [i,n] of rounds.entries())for(const mode of [...modes.slice(i),...modes.slice(0,i)])await run(mode,n)})().catch(e=>{
  console.error(e);
  // Only the disposable test process can reach this point if cleanup also hung.
  process.exitCode=1;
  setTimeout(()=>process.exit(1),1000).unref();
});
