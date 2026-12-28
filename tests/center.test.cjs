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
    if(!name.endsWith('.md')&&!name.endsWith('.json')&&!['src','tests','scripts','extension','preview.command'].includes(name))continue;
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
test('one edit updates all and only affected centers, then retires the prior rule',t=>{
  const {read,write,sync,check,pack}=fixture(t);
  check();
  const original=read(master),design=read('DESIGN_CENTER.md');
  write(master,original+'\n<!-- to TASK_CENTER ISSUE_CENTER -->\nTemporary decision.\n<!-- /to -->\n');
  assert.match(check(false),/TASK_CENTER/);assert.match(pack(false),/ISSUE_CENTER/);
  sync();check();assert.doesNotMatch(sync(),/Updated/);
  assert.equal(read('DESIGN_CENTER.md'),design);
  for(const n of ['TASK_CENTER.md','ISSUE_CENTER.md'])assert.match(read(n),/Temporary decision/);
  write(master,original);sync();check();
  for(const n of ['TASK_CENTER.md','ISSUE_CENTER.md'])assert.doesNotMatch(read(n),/Temporary decision/);
});
test('definition changes propagate without overwriting specialist notes',t=>{
  const {read,write,sync,check}=fixture(t);
  write('DESIGN_CENTER.md',read('DESIGN_CENTER.md')+'\nSpecialist note.\n');
  write(master,read(master).replace('<!-- to DESIGN_CENTER -->','<!-- to DESIGN_CENTER -->\nNew commitment.'));
  sync();check();
  assert.match(read('DESIGN_CENTER.md'),/New commitment/);
  assert.match(read('DESIGN_CENTER.md'),/Specialist note/);
  write('DESIGN_CENTER.md',read('DESIGN_CENTER.md').replace('New commitment.','Drift.'));
  check(false);
});
test('typos, incomplete routes and missing markers stop before writing',t=>{
  const {read,write,sync,check}=fixture(t);
  const raw=read(master),old=read('README.md');
  write(master,raw+'\n<!-- to NO_SUCH_CENTER -->\nx\n<!-- /to -->\n');sync(false);
  write(master,raw+'\n<!-- to AGENTS -->\nx\n');sync(false);
  write(master,raw+'\n<!-- to README -->\nx\n<!-- /to -->\n');
  write('TASK_CENTER.md',read('TASK_CENTER.md').replace('<!-- development:end -->',''));
  sync(false);assert.equal(read('README.md'),old);
});
test('new centers cannot silently miss shared decisions',t=>{
  const {write,check}=fixture(t);
  write('NEW_CENTER.md','# New');assert.match(check(false),/NEW_CENTER/);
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

test('handoff keeps all issues and tasks, even when changing versions',t=>{
  const {read,write,sync,check}=fixture(t);
  const issues=read('ISSUE_CENTER.md'),rule=read(master);
  const row=issues.split('\n').find(x=>x.startsWith('| <a name="td-i124"'));
  assert.ok(row);
  write('ISSUE_CENTER.md',issues.replace(row,''));
  assert.match(check(false),/I124/);
  write('ISSUE_CENTER.md',issues+'\n'+row+'\n');
  assert.match(sync(false),/I124/);
  write('ISSUE_CENTER.md',issues);
  write(master,rule.replace(/^\| \[I144\].+$/m,''));
  assert.match(sync(false),/I144/);
  write(master,rule);check();
});
test('v7 blocks open issues, unsupported exclusions, empty evidence and different binaries',t=>{
  const {read,write,sync,run}=fixture(t);
  const name='ISSUE_CENTER.md',review=ok=>run(process.execPath,['scripts/review.cjs'],ok);
  write('extension/content.js','// fixture v7');
  // Simulate the milestone in a temporary copy without changing real results.
  if(JSON.parse(read('extension/manifest.json')).version_name==='6'){
    write(master,read(master).replace('# Turndeck 6 ','# Turndeck 7 '));sync();
  }
  const initial=read(name).replace(/^\*\*复验构建\*\* · .+$/m,'**复验构建** · 待复验')
    .replace(/^(\| <a name="td-i(?:12[4-9]|13[0-9]|14[0-4])".+ \| )[^|]+ \|$/gm,'$1待复验 |');
  write(name,initial);
  const log=review(false);assert.match(log,/I124 .* I137 .* I144/);
  const stamp=log.match(/复验构建 · (\d+ \/ [a-f0-9]{64})/)[1];
  const done=initial.replace('复验构建** · 待复验','复验构建** · '+stamp)
    .replaceAll(' | 待复验 |',' | 通过 · 隔离测试的模拟结果 |');
  write(name,done.replace('通过 · 隔离测试的模拟结果','通过'));assert.match(review(false),/I124/);
  write(name,done.replace(' | 通过 ·',' | 排除 ·'));assert.match(review(false),/I124/);
  write(name,done.replace(/(td-i140".+? )通过 ·/,'$1排除 ·'));assert.match(review(false),/I140/);
  write(name,done.replace(/(td-i144".+? )通过 ·/,'$1待复验 ·'));assert.match(review(false),/I144/);
  write(name,done.replace(/(td-i135".+? )通过 ·/,'$1排除 ·'));review(true);
  write('extension/content.js','// different build');
  assert.match(review(false),/同一构建/);
});
