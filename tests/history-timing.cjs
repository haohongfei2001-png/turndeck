// node tests/history-timing.cjs [--raw] [--absolute] [--separate-mount] after building. Disposable profiles.
// First measurable layout in an animation frame, not physical presentation.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const extension=path.resolve(__dirname,'../extension');
const source=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8')
  .replace('data-logged-out','').replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="td-timing">');
const setup={initial:24,total:120,batch:12,delay:80,distance:620,pulses:4,interval:24,
  absolute:process.argv.includes('--absolute'),separateMount:process.argv.includes('--separate-mount')};
const modes=['native','installed','split'];
function install({total,initial,batch,delay,split,separateMount}){
  document.addEventListener('DOMContentLoaded',()=>{
    const host=document.querySelector('#scroll'),list=document.querySelector('#thread-list');
    const question=i=>'问题 '+i,answer=i=>'回答 '+i+(i===total?'，长文。'.repeat(1150):'');
    list.replaceChildren();
    for(let i=1;i<=total;i++){append('user',question(i));append('assistant',answer(i))}
    const nodes=Array.from(list.children),older=[];
    for(let i=0;i<nodes.length;i+=2){
      const group=document.createElement('div');group.dataset.virtualizedTurn='';
      group.append(nodes[i],nodes[i+1]);older.push(group);
    }
    list.append(...older.splice(-initial));
    const root=()=>document.getElementById('turndeck-root')?.shadowRoot;
    const state=window.timing={requests:0,duplicates:0};
    window.addEventListener('wheel',e=>{
      if(!e.isTrusted||e.deltaY>=0||!state.sample)return;
      const s=state.sample;
      s.source??=e.timeStamp;s.lastSource=e.timeStamp;s.start??=performance.now();s.last=performance.now();s.distance-=e.deltaY;
    },{capture:true,passive:true});
    host.addEventListener('scroll',()=>{
      if(host.scrollTop>0||!state.sample)return;
      const s=state.sample;
      if(s.request!==undefined||s.start===undefined){state.duplicates++;return}
      state.requests++;s.request=performance.now();
      setTimeout(()=>{
        const rows=older.splice(-batch);
        // Match hosts which insert one wrapper at a time in the same
        // delivery. Keep the batch, input timing and order checks intact.
        if(separateMount)for(let i=rows.length-1;i>=0;i--)list.prepend(rows[i]);
        else list.prepend(...rows);
        s.mount=performance.now();
        const head='turn-'+(2*older.length+1);
        function ready(){
          const el=split?root().querySelector('nav .turn'):list.querySelector('[data-turn=user]');
          if(el&&(split?el.dataset.tdTurn:el.dataset.turnId)===head&&!el.disabled&&el.offsetHeight){
            s.frame=performance.now();return;
          }
          requestAnimationFrame(ready);
        }
        // Give both hosts the same mutation delivery opportunity before sampling.
        queueMicrotask(()=>requestAnimationFrame(ready));
      },delay);
    },{passive:true});
    state.verify=count=>{
      const cards=split&&root().querySelectorAll('nav .turn');
      if(list.children.length!==count||older.length!==total-count||split&&cards.length!==count)
        throw Error('Lost or duplicated a batch at '+count);
      for(let i=0;i<count;i++){
        const n=total-count+i+1,[q,a]=list.children[i].children;
        if(q.dataset.turnId!=='turn-'+(2*n-1)||a.dataset.turnId!=='turn-'+2*n||
          q.textContent!==question(n)||a.textContent!==answer(n)||
          split&&(cards[i].dataset.tdTurn!==q.dataset.turnId||cards[i].textContent!==question(n)))
          throw Error('Incorrect pair or order at '+n+' of '+count);
      }
      if(split&&(!cards[count-1].matches('[aria-current=true]')||Math.abs(host.scrollTop-380)>1||
          root().querySelector('.draft textarea').value!=='未发草稿'))throw Error('Reader or draft moved');
      if(fixture.sent.length||state.duplicates)throw Error('Unexpected submission or duplicate request');
      return state.sample;
    };
  },{once:true});
}
async function run(mode,round){
  const split=mode==='split',enabled=mode!=='native',errors=[];
  const url='https://chatgpt.com/c/history-timing-'+mode+'-'+round;
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    executablePath:require('../scripts/browser-path.cjs')(),locale:'zh-CN',viewport:{width:1360,height:840},
    ignoreDefaultArgs:enabled?['--disable-extensions']:[],
    args:['--host-resolver-rules=MAP * ~NOTFOUND',...(enabled?['--disable-extensions-except='+extension,'--load-extension='+extension]:[])]});
  try{
    await ctx.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url()===url
      ?r.fulfill({contentType:'text/html;charset=utf-8',body:source}):r.abort());
    const p=await ctx.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(install,{...setup,split});await p.goto(url);await p.bringToFront();
    const root=p.locator('#turndeck-root'),host=p.locator('#scroll'),pane=split?root.locator('nav'):host;
    if(split){
      await require('./enter.cjs')(root.locator('.entry'));
      await root.locator('.turn').last().click();await root.locator('.draft textarea').fill('未发草稿');
      await host.evaluate(el=>el.scrollTop=380);
    }else if(enabled)await root.locator('.entry').waitFor();
    else assert.equal(await root.count(),0);
    await p.waitForTimeout(250);
    await p.evaluate(count=>timing.verify(count),setup.initial);
    const rows=[];
    for(let count=setup.initial+setup.batch;count<=setup.total;count+=setup.batch){
      // Reset only the approach distance. Actual loading is driven by real wheel input.
      await pane.evaluate(async(el,distance)=>{
        timing.sample=null;el.scrollTop=distance;
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
        if(el.scrollTop!==distance)throw Error('Invalid starting distance '+el.scrollTop);
      },setup.distance);
      const b=await pane.boundingBox();
      await p.mouse.move(b.x+b.width*.48,b.y+b.height*.4);
      await p.evaluate(()=>{timing.sample={distance:0}});
      if(setup.absolute){
        // Send to one clock. An acknowledgement must never pace the
        // next packet. Retain the original serial comparison separately.
        const start=performance.now()+50;
        await Promise.all(Array.from({length:setup.pulses},async (_,i)=>{
          await new Promise(done=>setTimeout(done,Math.max(0,start+setup.interval*i-performance.now())));
          await p.mouse.wheel(0,-setup.distance/setup.pulses);
        }));
      }else for(let i=0;i<setup.pulses;i++){
        const start=performance.now();
        await p.mouse.wheel(0,-setup.distance/setup.pulses);
        if(i+1<setup.pulses)await p.waitForTimeout(Math.max(0,setup.interval-(performance.now()-start)));
      }
      await p.waitForFunction(distance=>timing.sample.frame&&timing.sample.distance>=distance-1,setup.distance);
      // The last compositor delta may land after the first usable frame.
      // Keep it in its own batch, outside the measured timestamps.
      await p.waitForTimeout(180);
      const s=await p.evaluate(count=>timing.verify(count),count);
      if(split){
        const residual=await pane.evaluate((rail,size)=>{
          const rows=rail.querySelectorAll('.turn');
          return rail.scrollTop-(rows[size].getBoundingClientRect().top-rows[0].getBoundingClientRect().top);
        },setup.batch);
        assert.ok(Math.abs(residual)<2,'A wheel delta was applied twice or lost: '+residual+'px');
      }
      rows.push({mode,round,count,physical:s.frame-s.source,span:s.lastSource-s.source,delivery:s.start-s.source,
        gesture:s.last-s.start,toRequest:s.request-s.start,
        toMount:s.mount-s.start,host:s.mount-s.request,layout:s.frame-s.mount,usable:s.frame-s.start});
    }
    assert.equal(await p.evaluate(()=>timing.requests),rows.length);
    // Opening after the last native prepend must include the whole range.
    if(mode==='installed'){
      await require('./enter.cjs')(root.locator('.entry'));
      const labels=await root.locator('nav .turn').allTextContents();
      assert.deepEqual(labels,Array.from({length:setup.total},(_,i)=>'问题 '+(i+1)));
    }
    assert.deepEqual(errors,[]);return rows;
  }finally{await ctx.close()}
}
function summary(rows){
  return Object.fromEntries(['physical','span','delivery','gesture','toRequest','host','toMount','layout','usable'].map(key=>{
    const x=rows.map(row=>row[key]).sort((a,b)=>a-b),n=x.length;
    const ms=v=>Math.round(v*10)/10;
    return [key,{median:ms((x[Math.floor((n-1)/2)]+x[Math.floor(n/2)])/2),p95:ms(x[Math.ceil(n*.95)-1]),max:ms(x[n-1])}];
  }));
}
async function main(){
  const rows=[];
  for(let r=0;r<modes.length;r++)for(let i=0;i<modes.length;i++){
    const mode=modes[(i+r)%modes.length];
    const batch=await run(mode,r+1);
    console.error(mode,r+1,batch.length,'batches',summary(batch).usable);rows.push(...batch);
  }
  const results=Object.fromEntries(modes.map(mode=>{
    const sample=rows.filter(row=>row.mode===mode);return [mode,{n:sample.length,...summary(sample)}];
  }));
  console.log(JSON.stringify({setup,unit:'ms',results,rows:process.argv.includes('--raw')?rows:undefined},null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1});
