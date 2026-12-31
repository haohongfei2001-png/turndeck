// Simulate rule edits and version replacement in an isolated copy only.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const source=path.resolve(__dirname,'..'),master='DEVELOPMENT_CENTER.md';
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-center-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=n=>path.join(dir,n),read=n=>fs.readFileSync(file(n),'utf8');
  const write=(n,s)=>fs.writeFileSync(file(n),s);
  for(const name of fs.readdirSync(source)){
    if(!name.endsWith('.md')&&!name.endsWith('.json')&&!['src','tests','scripts','extension','design','preview.command'].includes(name))continue;
    fs.cpSync(path.join(source,name),file(name),{recursive:true});
  }
  const run=(cmd,args,pass=true)=>{
    const r=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
    if(r.error)throw r.error;
    assert.equal(r.status===0,pass,[cmd,...args,r.stdout,r.stderr].join(' '));
    return r.stdout+r.stderr;
  };
  const sync=(ok=true)=>run(process.execPath,['scripts/center.cjs','--write'],ok);
  const check=(ok=true)=>run(process.execPath,['scripts/center.cjs'],ok);
  const pack=(ok=true)=>run('python3',['scripts/package.py'],ok);
  return {file,read,write,sync,check,pack,run};
}
test('verify keeps its own baseline argument and rejects the live output directory',t=>{
  const {file,run}=fixture(t);
  const log=run(process.execPath,['scripts/verify.cjs',file('extension')],false);
  assert.match(log,/Turndeck rules and version agree/);
  assert.match(log,/npm run verify --/);
  assert.doesNotMatch(log,/Usage: node scripts/);
});
test('replace the current version in place, retain evidence, dependencies and old packages',t=>{
  const {file,read,write,sync,check,pack}=fixture(t);
  const manifest=()=>JSON.parse(read('extension/manifest.json'));
  const v=manifest().version_name,next=String(Number(v)+1);
  const priorBuild=read('TASK_CENTER.md').split('<!-- evidence -->')[1].split('\n').slice(1).join('\n');
  const lock=JSON.parse(read('package-lock.json'));
  write('extension/content.js','// isolated fixture');
  pack();
  const previous='Turndeck-'+v+'.zip',old=fs.readFileSync(file('.local/'+previous));
  fs.mkdirSync(file('.local/archive'));
  write('.local/archive/'+previous,'existing');write('.local/other.zip','unrelated');
  write(master,read(master).replace('# Turndeck '+v+' ','# Turndeck '+next+' '));
  check(false);sync();check();
  assert.equal(manifest().version_name,next);assert.equal(manifest().version,next+'.0.0');
  assert.equal(JSON.parse(read('package.json')).version,manifest().version);
  lock.version=lock.packages[''].version=manifest().version;
  assert.deepEqual(JSON.parse(read('package-lock.json')),lock);
  assert.ok(read('TASK_CENTER.md').includes('Turndeck '+next+' 待实测'));
  assert.ok(read('TASK_CENTER.md').endsWith(priorBuild));
  assert.ok(read('README.md').includes('Turndeck-'+next+'.zip'));
  pack();pack();
  assert.deepEqual(fs.readdirSync(file('.local')).filter(n=>/^Turndeck-/.test(n)),['Turndeck-'+next+'.zip']);
  assert.equal(read('.local/archive/'+previous),'existing');
  assert.deepEqual(fs.readFileSync(file('.local/archive/Turndeck-'+v+'-1.zip')),old);
  assert.equal(read('.local/other.zip'),'unrelated');
  write(master,read(master).replace('# Turndeck '+next+' ','# Turndeck '+v+' '));
  sync(false);assert.equal(manifest().version_name,next);
});

test('AI edits remain authoritative; version sync never rewrites professional content',t=>{
  const {read,write,check,sync}=fixture(t);
  const file='DESIGN_CENTER.md',text=read(file)+'\n新增的局部设计结论。\n';
  write(file,text);sync();check();assert.equal(read(file),text);
  write(master,read(master).replace('## 产品定义','## 产品定义\n未发稿只保存 3 天。'));
  assert.match(check(false),/Retention/);sync(false);assert.equal(read(file),text);
});
test('conflicting development lines, policies, and unassigned centers are detected',t=>{
  const {read,write,check}=fixture(t);
  for(const [name,before,after] of [['TASK_CENTER.md','## 当前任务','## 当前任务\n同时维护第五版和第六版两条开发线。'],
    ['extension/options.html','保留 7 天','保留 4 天'],['README.md','保留 7 天','保留 9 天'],
    ['DESIGN_CENTER.md','## 产品规范','## 产品规范\n[失效](missing.md)']]){
    const text=read(name);write(name,text.replace(before,after));check(false);write(name,text);
  }
  write('NEW_CENTER.md','# Turndeck 7 新中心');assert.match(check(false),/NEW_CENTER/);
});
test('original P0 and new handoff need a task, executable scenario and concrete evidence',t=>{
  const {read,write,check}=fixture(t);
  for(const [file,pattern,change] of [
    ['TASK_CENTER.md',/\[I61\]\(ISSUE_CENTER.md#td-i61\)/,''],
    ['tests/focused.cjs',"'retry-owner',",''],
    ['ISSUE_CENTER.md',/^\| <a name="td-i124".+$/m,''],
    ['TASK_CENTER.md',/^\| \[I137\].+$/m,''],
    ['TASK_CENTER.md','[接续输入](tests/continuation.cjs)','[接续输入](tests/durability.cjs)'],
    ['tests/focused.cjs',",'continuation'",''],
    ['tests/host.cjs',"['ready','editor','form']","['editor','form']"],
    ['tests/durability.cjs',"check('I149-pointer'","if(false)check('I149-pointer'"],
    ['tests/next-input.cjs',"check('I127-unexpected-file'","if(false)check('I127-unexpected-file'"],
    ['ISSUE_CENTER.md',/^(\| <a name="td-i124".+? \| )[^|]+ \|$/m,'$1通过 · 已检查 |']]){
    const raw=read(file);write(file,raw.replace(pattern,change));check(false);write(file,raw);
  }
  check();
});
test('changing tests or runtime invalidates evidence, and an unexecuted P0 cannot pass',t=>{
  const {file,write,read}=fixture(t);write('extension/content.js','// build');
  // The synthetic inventory below is not a run of the browser suites.
  t.mock.method(console,'log',()=>{});
  const review=require(file('scripts/review.cjs')),set=review.records();
  const data={build:review.stamp(),completed:['center','timing',...review.suites,'installed'],integration:require(file('tests/integration.cjs')),browser:require(file('tests/focused.cjs')).browser};
  assert.throws(()=>review.verify({...data,completed:data.completed.slice(0,-1)}),/Missing installation/);
  // Never depend on an actual signed-in run existing for a new version.
  // Only this disposable fixture receives synthetic evidence.
  data.zip='a'.repeat(64);
  const base=read('ISSUE_CENTER.md');
  const sample='| 现场 I147 | 通过 | Mac 输入法取消、选词和回车仅交付一次。 |';
  const live=(row,version=data.build.version)=>write('ISSUE_CENTER.md',
    '## Test build\n\n**复验构建** · Turndeck '+version+'，现场复验包 `'+data.zip+'`\n'+row+'\n\n## Archive\n'+base);
  live(sample,Number(data.build.version)-1);
  assert.equal(review.verify(data).length,set.states.size,'An older version grants no live passes');
  live('');
  assert.equal(review.verify(data).length,set.states.size,'A header alone grants no live passes');
  live(sample.replace('通过','部分'));assert.ok(review.verify(data).includes('I147'));
  live(sample);assert.ok(!review.verify(data).includes('I147'));
  live(sample+'\n'+sample);assert.throws(()=>review.verify(data),/duplicate/);
  live(sample.replace('I147','I9999'));assert.throws(()=>review.verify(data),/invalid/);
  live(sample.replace(/Mac .+。/,'已检查'));assert.throws(()=>review.verify(data),/invalid/);
  live(sample);
  assert.equal(review.verify({...data,zip:'0'.repeat(64)}).length,set.states.size);
  assert.throws(()=>review.verify({...data,browser:data.browser.filter(n=>n!=='retry-owner')}),/retry-owner/);
  assert.throws(()=>review.verify({...data,integration:data.integration.filter(n=>!n.startsWith('I124-'))}),/I124/);
  assert.throws(()=>review.verify({...data,integration:data.integration.slice(1)}),/case in integration/);
  assert.throws(()=>review.verify({...data,browser:[...data.browser,data.browser[0]]}),/case in browser/);
  for(const n of ['extension/content.js','extension/popup.js','extension/activity.js','extension/popup.css','extension/options.css','design/preferences/Turndeck-Preferences.html','tests/next-input.cjs']){
    const old=read(n);write(n,old+'\n');assert.throws(()=>review.verify(data),/changed/);write(n,old);
  }
});

const {launch,placement,preflight}=require('./test-window.cjs');
const primary={left:0,top:30,width:1920,height:1050};
const narrow={left:-800,top:0,width:800,height:1280};
const side={left:-1920,top:0,width:1920,height:1080};
const viewport={width:1440,height:900};
test('background never reads the desktop and legacy environment cannot opt into visible or primary',async()=>{
  const options={headless:true,viewport};
  const stub={launchPersistentContext:async(_,opts)=>opts};
  assert.equal(await launch(stub,'',options,{preflight:assert.fail}),options);
  const env={TD_HEADFUL:'1',TD_VISIBLE:'1',TD_SCREEN:'primary'};
  assert.throws(()=>preflight(viewport,assert.fail,[],env),/deferred/);
  assert.throws(()=>preflight(viewport,assert.fail,['--visible'],env),/deferred/);
  for(const name of ['site','multiline','performance','workflow','installed']){
    const script=fs.readFileSync(path.join(__dirname,name+'.cjs'),'utf8');
    assert.doesNotMatch(script,/TD_HEADFUL|TD_VISIBLE|TD_SCREEN/);
    assert.match(script,/test-window\.cjs/);
  }
});
test('no primary fallback or viewport reduction, even for a former primary override',async()=>{
  for(const screens of [[primary],[primary,narrow]]){
    assert.throws(()=>placement(screens,viewport,true),/secondary/);
    const mac={preflight:v=>preflight(v,()=>({screens,idle:20}),['--visible'],{})};
    await assert.rejects(launch({launchPersistentContext:assert.fail},'',{headless:false,viewport},mac),/secondary/);
  }
  assert.equal(placement([primary,narrow],{width:680,height:840}).area,narrow);
  const above={left:0,top:-1080,width:1920,height:1080};
  assert.deepEqual(placement([primary,narrow,above],viewport).args,['--window-position=0,-1080','--window-size=1456,996']);
  for(const idle of [0,2,NaN,undefined]){
    assert.throws(()=>preflight(viewport,()=>({screens:[primary,side],idle}),['--visible'],{}),/in use/);
  }
});
test('only the isolated context closes if misplaced or interrupted, without a second launch',async t=>{
  const options={headless:false,viewport,args:['--load-extension=fixture']};
  let bounds=primary,closed=0,stopped=0,opened=0,interrupt;
  const mac={preflight:v=>preflight(v,()=>({screens:[primary,side],idle:20}),['--visible'],{}),
    watchDesktop:(_,stop)=>{interrupt=stop;return ()=>stopped++}};
  const browser={launchPersistentContext:async(_,opts)=>{
    opened++;
    assert.deepEqual(opts.args,[...options.args,'--window-position=-1920,0','--window-size=1456,996']);
    const ctx=new (require('node:events').EventEmitter)();
    return Object.assign(ctx,{pages:()=>[{}],close:async()=>{closed++;ctx.emit('close')},
      newCDPSession:async()=>({send:async()=>({bounds}),detach:async()=>{}})});
  }};
  const open=()=>launch(browser,'',options,mac);
  await assert.rejects(open(),/outside selected display/);
  assert.equal(closed,1);assert.equal(interrupt,undefined);
  bounds=side;
  const ctx=await open();
  await ctx.close();
  assert.equal(stopped,1);
  await open();
  const code=process.exitCode;
  t.mock.method(console,'error',()=>{});
  try{
    interrupt();
    assert.equal(process.exitCode,1);
    await assert.rejects(open(),/Desktop input/);
    const bg={headless:true,viewport};
    assert.equal(await launch({launchPersistentContext:async(_,opts)=>opts},'',bg,mac),bg);
  }finally{process.exitCode=code}
  assert.deepEqual([opened,closed,stopped],[3,3,2]);
});

test('independent checks still run after a failed suite without granting a pass',t=>{
  const {file,write,run}=fixture(t);
  // Use the actual runner with stand-ins for external processes. No browser,
  // packaging or real verification record can be touched by this fixture.
  write('scripts/check-failure.cjs',`
    const child=require('node:child_process');
    child.spawnSync=(_,args)=>({stdout:'',stderr:'',status:args.includes('tests/integration.cjs')?1:0});
    require('./verify.cjs');
  `);
  fs.mkdirSync(file('node_modules/typescript/bin'),{recursive:true});
  write('node_modules/typescript/bin/tsc','// resolved only, never executed');
  write('scripts/browser-path.cjs','module.exports=()=>undefined');
  write('extension/content.js','// test runtime');
  const old=fs.mkdtempSync(path.join(os.tmpdir(),'td-previous-'));
  t.after(()=>fs.rmSync(old,{recursive:true,force:true}));
  fs.cpSync(file('extension'),old,{recursive:true});
  const log=run(process.execPath,['scripts/check-failure.cjs',old],false);
  assert.match(log,/Failed suites: integration/);
  assert.ok(log.includes('[browser]')&&log.includes('[print]')&&!log.includes('[package]'));
  assert.ok(!fs.existsSync(file('.local/verification.json')));
});
