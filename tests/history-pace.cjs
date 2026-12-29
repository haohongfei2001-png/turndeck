// Build first, then node tests/history-pace.cjs [--long] [--raw] [--click-cadence].
// Offline, real wheel and click inputs. These frame samples check layout,
// text and hit targets. They do not prove physical presentation at 60/120Hz.
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
const ext=path.resolve(__dirname,'../extension');
const source=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8')
  .replace('data-logged-out','').replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="td-pace">');
const config={total:process.argv.includes('--long')?504:120,initial:24,batch:12,delay:80,period:92,clickPeriod:120,clickCadence:process.argv.includes('--click-cadence')};
function install({total,initial,batch,delay}){
  document.addEventListener('DOMContentLoaded',()=>{
    const list=document.querySelector('#thread-list'),host=document.querySelector('#scroll'),older=[];
    list.replaceChildren();
    for(let i=1;i<=total;i++){append('user','问题 '+i);append('assistant','回答 '+i)}
    const nodes=Array.from(list.children);
    for(let i=0;i<nodes.length;i+=2){
      const g=document.createElement('div');g.dataset.virtualizedTurn='';
      g.append(nodes[i],nodes[i+1]);older.push(g);
    }
    list.append(...older.splice(-initial));
    list.dataset.virtualizedTurnsAbove=String(!!older.length);
    const state=window.pace={events:[],pages:[],frames:[],overlap:0};
    let loading=false;
    host.addEventListener('scroll',()=>{
      if(!state.armed||host.scrollTop>0||!older.length)return;
      if(loading){state.overlap++;return}
      const page={request:performance.now()};state.pages.push(page);loading=true;
      setTimeout(()=>{
        list.prepend(...older.splice(-batch));loading=false;
        list.dataset.virtualizedTurnsAbove=String(!!older.length);
        page.first=older.length+1;page.mount=performance.now();
      },delay);
    });
    // Keep both physical targets and the actual click recipient. A
    // stationary release across a scrolling button boundary can produce
    // a click on nav. Count it only if the intended answer is also shown.
    let release=0;
    window.addEventListener('pointerup',e=>{
      if(!state.armed||!e.isTrusted)return;
      const row=e.composedPath().find(el=>el.classList?.contains('turn'));
      release=row?(+row.dataset.tdTurn.slice(5)+1)/2:0;
    },true);
    for(const kind of ['wheel','click'])window.addEventListener(kind,e=>{
      if(!state.armed||!e.isTrusted)return;
      const card=e.composedPath().find(el=>el.classList?.contains('turn'));
      state.events.push({kind,source:e.timeStamp,at:performance.now(),y:e.clientY,dy:e.deltaY,released:kind==='click'&&e.composedPath()[0]?.tagName==='NAV'?release:0,id:card?(+card.dataset.tdTurn.slice(5)+1)/2:0});
    },{capture:true,passive:true});
    state.start=()=>{
      const root=document.getElementById('turndeck-root').shadowRoot,nav=root.querySelector('nav');
      let previous=total+1,ready=total+1;
      state.armed=true;
      function sample(){
        if(!state.armed)return;
        const head=nav.querySelector('.turn'),first=(+head.dataset.tdTurn.slice(5)+1)/2;
        if(first<previous){
          // Every newly available question must have its assigned body too.
          const cards=nav.querySelectorAll('.turn');
          for(let i=0;i<previous-first;i++){
            const n=first+i,group=list.children[i],row=cards[i];
            if(row?.textContent!=='问题 '+n||row.dataset.tdTurn!=='turn-'+(2*n-1)||row.disabled||
               group?.children[0].textContent!=='问题 '+n||group.children[1].textContent!=='回答 '+n||
               group.children[1].dataset.turnId!=='turn-'+(2*n))throw Error('Incorrect new pair '+n);
          }
          previous=first;
        }
        if(head.offsetHeight)ready=first;
        const current=nav.querySelector('.turn[aria-current=true]');
        const answer=host.querySelector('[data-td-answer] .markdown'),rect=answer?.getBoundingClientRect();
        const box=host.getBoundingClientRect(),n=current?(+current.dataset.tdTurn.slice(5)+1)/2:0;
        const readable=n&&rect?.height&&rect.top>=box.top-1&&rect.top<box.bottom&&
          answer.textContent==='回答 '+n&&answer.closest('[data-turn-id]').dataset.turnId==='turn-'+(2*n)&&
          answer.checkVisibility({visibilityProperty:true,opacityProperty:true})?n:0;
        state.frames.push({at:performance.now(),ready,readable,selected:n,top:nav.scrollTop});
        requestAnimationFrame(sample);
      }
      sample();
    };
  },{once:true});
}
async function exercise(ctx,prepared,factor,profile){
  const page=await ctx.newPage(),errors=[];
  try{
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6500);
    await page.addInitScript(install,{...config,initial:prepared?config.total:config.initial});
    await page.goto('https://chatgpt.com/c/pace-'+(prepared?'full':'web')+'-'+factor);
    const root=page.locator('#turndeck-root');
    await require('./enter.cjs')(root.locator('.entry'));
    await root.locator('.turn').last().click();await root.locator('.draft textarea').fill('保留');
    const view=await root.locator('nav').evaluate(n=>{
      n.scrollTop=n.scrollHeight;
      const box=n.getBoundingClientRect(),cards=n.querySelectorAll('.turn');
      const r=cards[cards.length-1].getBoundingClientRect(),b=cards[cards.length-2].getBoundingClientRect();
      return {x:r.right-26,y:box.top+box.height*.4,h:box.height,
        row:r.top-b.top,last:r.top+r.height/2,range:n.scrollTop};
    });
    assert.ok(view.row>0&&view.range>0);
    if(prepared&&!profile.length){
      const {total,period}=config,unit=view.row*3;
      const first=await root.locator('nav').evaluate(n=>{
        n.scrollTop=0;const r=n.querySelector('.turn').getBoundingClientRect();
        n.scrollTop=n.scrollHeight;return r.top+r.height/2;
      });
      let at=0;
      const move=sign=>{
        for(let distance=0;distance<view.range;distance+=unit){
          const amount=Math.min(unit,view.range-distance);
          const remain=sign<0?view.range-distance-amount:distance+amount;
          profile.push({kind:'wheel',at,dy:amount*sign,y:view.y,target:Math.floor(remain/view.row)+1});
          at+=period;
        }
      };
      const select=(start,sign,base)=>{
        // Keep the original wheel-to-click stress case by default.
        // Independently test entering a series at the same pace as all
        // its following clicks. Both are fixed BEFORE collecting data.
        if(config.clickCadence)at+=config.clickPeriod-period;
        for(const i of [0,4,2,6,0]){
          profile.push({kind:'click',at,y:base+i*view.row*sign,target:start+i*sign});at+=config.clickPeriod;
        }
      };
      move(-1);select(1,1,first);move(1);select(total,-1,view.last);
    }
    await page.mouse.move(view.x,view.y);await page.waitForTimeout(180);
    const client=await ctx.newCDPSession(page);
    await page.evaluate(()=>pace.start());
    const actions=profile.map(step=>({...step,at:step.at/factor})),start=performance.now()+60;
    // Dispatch according to a fixed clock. Neither a missing page nor an
    // unacknowledged previous input reschedules the user's next action.
    await Promise.all(actions.map(async step=>{
      await new Promise(done=>setTimeout(done,Math.max(0,start+step.at-performance.now())));
      const point={x:view.x,y:step.y};
      if(step.kind==='wheel')return client.send('Input.dispatchMouseEvent',{...point,type:'mouseWheel',deltaX:0,deltaY:step.dy});
      const click={...point,button:'left',clickCount:1};
      await client.send('Input.dispatchMouseEvent',{...click,type:'mousePressed'});
      await client.send('Input.dispatchMouseEvent',{...click,type:'mouseReleased'});
    }));
    await page.waitForTimeout(500);
    const result=await page.evaluate(()=>{pace.armed=false;return {events:pace.events,frames:pace.frames,pages:pace.pages,overlap:pace.overlap,sent:fixture.sent}});
    assert.deepEqual(errors,[]);assert.deepEqual(result.sent,[]);
    assert.equal(await root.locator('.draft textarea').inputValue(),'保留');
    // Replay the complete, observed input trace (not the time it takes a
    // slower version to finish a load). Refuse to calibrate on lost events.
    if(prepared&&factor===1){
      assert.equal(result.events.length,profile.length,'Incomplete calibration');
      // Passive wheel listeners can run several frames after dispatch.
      // Use input creation time so this delay does not compress the
      // interval before the first click a second time on replay.
      for(let i=0;i<profile.length;i++)profile[i].at=result.events[i].source-result.events[0].source;
    }
    return measure(actions,result,prepared,factor);
  }finally{await page.close()}
}
function measure(actions,{events,frames,pages,overlap},prepared,factor){
  const start=events[0]?.source;assert.ok(start!==undefined);
  const times=[],supply=[],observed=[];let wrong=0,replaced=0;
  for(const [i,step] of actions.entries()){
    const due=start+step.at,input=events[i];
    const armed=frames.find((f,j)=>f.ready<=step.target&&frames[j+1]?.ready<=step.target);
    const lead=armed?due-armed.at:null;
    if(step.dy<0)supply.push(lead);
    const detail={...step,lead,dispatch:input?input.source-due:null,handler:input?input.at-input.source:null};
    if(step.kind==='click'){
      const next=actions[i+1];
      const valid=input?.kind==='click'&&(input.id||input.released)===step.target;
      if(valid&&!input.id)detail.railRelease=true;
      const end=next?.kind==='click'?start+next.at:Infinity;
      const shown=valid&&frames.find((f,j)=>f.at>=input.at&&f.at<end&&f.readable===step.target&&frames[j+1]?.readable===step.target);
      if(shown){
        detail.click=shown.at-input.source;detail.total=shown.at-start;times.push(detail.click);
      }else if(valid&&end<Infinity){detail.replaced=true;replaced++}
      else {detail.miss=true;wrong++}
    }
    observed.push(detail);
  }
  const ms=v=>Math.round(v*10)/10,p95=x=>x.length?ms([...x].sort((a,b)=>a-b)[Math.ceil(x.length*.95)-1]):null;
  const valid=supply.filter(n=>n!==null),minimum=valid.length?ms(Math.min(...valid)):null;
  const first=observed.find(a=>a.target===1&&a.kind==='click');
  const summary={prepared,factor,events:events.length,expected:actions.length,overlap,
    batches:pages.length,readyFirst:frames.at(-1).ready,minimumLead:minimum,
    late:valid.filter(x=>x<0).length,missing:supply.length-valid.length,wrong,replaced,
    railReleases:observed.filter(x=>x.railRelease).length,clickP95:p95(times),firstQuestionMs:first?.total==null?null:ms(first.total),
    inputDelayP95:p95(observed.map(x=>x.dispatch).filter(n=>n!==null)),
    handlerDelayP95:p95(observed.map(x=>x.handler).filter(n=>n!==null))};
  return {...summary,...(process.argv.includes('--raw')?{observed,events,pages,frames}:{}),ok:
    overlap===0&&events.length===actions.length&&summary.late+summary.missing+wrong+replaced===0&&
    summary.clickP95!==null&&summary.clickP95<=50&&summary.readyFirst===1};
}
async function main(){
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    executablePath:require('../scripts/browser-path.cjs')(),locale:'zh-CN',viewport:{width:1360,height:840},
    ignoreDefaultArgs:['--disable-extensions'],args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext]});
  try{
    await ctx.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url().startsWith('https://chatgpt.com/c/pace-')
      ?r.fulfill({contentType:'text/html;charset=utf-8',body:source}):r.abort());
    const profile=[],results=[];
    const run=async(prepared,factor)=>{
      const r=await exercise(ctx,prepared,factor,profile);results.push(r);
      const {observed,events,pages,frames,...brief}=r;console.error(brief);return r;
    };
    await run(true,1);
    await run(true,2);
    for(const speed of [1,2,3,4,6,8])if(!(await run(false,speed)).ok&&speed>=2)break;
    console.log(JSON.stringify({config,results}));
    if(results.some(r=>r.factor<=2&&!r.ok))process.exitCode=1;
  }finally{await ctx.close()}
}
module.exports={install};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
