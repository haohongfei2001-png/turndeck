// Human decisions live in the centers. Evidence comes from completed test cases.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=n=>fs.readFileSync(path.join(root,n),'utf8');
const version=require('../extension/manifest.json').version_name;
const archive='.local/Turndeck-'+version+'.zip';
const suites=['history-store','history-options','history-archive','history-integrity','preferences-storage','preferences-activity','preferences-installed','preferences-design','popup-design','integration','browser','groups','persistence','draft-writes','flight-restart','options-appearance','daily','reentry','restart','activity','print','upgrade','design','multiline','workflow'];
const proof=path.join(root,'.local/verification.json');
function records(issues=read('ISSUE_CENTER.md'),tasks=read('TASK_CENTER.md')){
  const cases=[],required=new Set(),p0=new Set(),work=new Map();
  const families=new Map();
  require('../tests/focused.cjs')((name,run,family)=>{
    assert.equal(typeof run,'function',name);
    const id=name.split('-')[0];
    if(!families.has(id))families.set(id,new Set());
    families.get(id).add(family);cases.push(name);
  });
  assert.equal(new Set(cases).size,cases.length,'Duplicate test name');
  const critical=issues.split('## 安全与提交\n')[1].split('\n## ')[0];
  const dispatcher=require('../tests/focused.cjs').browser;
  for(const line of critical.split('\n').filter(s=>s.startsWith('| <a '))){
    const id=line.match(/\[(I\d+)\]/)?.[1];
    assert.ok(id&&!p0.has(id)&&tasks.includes('['+id+'](ISSUE_CENTER.md#td-'+id.toLowerCase()+')'),'Missing or duplicate P0 '+id);
    p0.add(id);
    const checks=[...line.matchAll(/\(tests\/([\w-]+)\.cjs\)/g)].map(m=>m[1]);
    assert.ok(checks.length,id+' missing regression');
    for(const test of checks){
      assert.ok(suites.includes(test)||dispatcher.includes(test),id+' unregistered '+test);
      required.add(test);
    }
  }
  for(const [,id,key,priority,row] of tasks.matchAll(/^\| \[(I\d+)\]\(ISSUE_CENTER.md#td-(i\d+)\) · (P[0-2]|风险) (.*)$/gm)){
    assert.ok(key===id.toLowerCase()&&!work.has(id)&&/TD-\d+/.test(row)&&row.includes('](tests/'),id+' invalid task');
    for(const family of families.get(id)??[])
      assert.ok(row.includes('](tests/'+family+'.cjs)'),id+' task links to a different regression: '+family);
    work.set(id,priority);
    if(priority==='P0'){assert.ok(!p0.has(id),id);p0.add(id)}
  }
  const states=new Map();
  for(const [,key,id,state] of issues.matchAll(/^\| <a name="td-(i\d+)"><\/a>(I\d+) · [^|\n]+\| [^|\n]+\| ([^|\n]+) \|$/gm)){
    assert.ok(id.toLowerCase()===key&&work.has(id)&&!states.has(id),id+' missing task or duplicate issue');
    if(/^(通过|排除|离线通过)/.test(state))
      assert.ok(/^(通过|排除|离线通过) · .{12,}/u.test(state)&&!/(已检查|待填写|TODO|实测环境与实际结果)/.test(state)&&
        (!state.startsWith('排除')||work.get(id)==='风险'),id+' give the environment, outcome and limits');
    states.set(id,state);
  }
  for(const id of work.keys())assert.ok(states.has(id)&&cases.some(n=>n.startsWith(id+'-')),id+' missing record or test');
  for(const n of cases)assert.ok(work.has(n.split('-')[0]),'Unassigned '+n);
  // The safety inventory cannot shrink to a negative-only test while
  // still claiming coverage of a working reader and first valid delivery.
  for(const [id,names] of [['I149',['native-removed','native-inert','native-hidden','pointer','hidden-host']],
                           ['I158',['continue-ready','continue-editor','continue-form']]]){
    assert.ok(p0.has(id)&&names.every(n=>cases.includes(id+'-'+n)),id+' missing usability regression');
  }
  assert.equal(p0.size,Number(issues.match(/共 (\d+) 项 P0/)?.[1]),'Check P0 inventory');
  return {states,p0,cases,required};
}
function digest(names){
  const hash=createHash('sha256');
  for(const name of names.sort())hash.update(name).update(createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest());
  return hash.digest('hex');
}
function stamp(){
  const inputs=['src','scripts','tests'].flatMap(dir=>fs.readdirSync(path.join(root,dir)).filter(n=>!n.startsWith('.')).map(n=>dir+'/'+n));
  return {version,runtime:digest(require('./runtime.json').map(n=>'extension/'+n)),
    checks:digest([...inputs,'design/preferences/Turndeck-Preferences.html','package.json','package-lock.json','tsconfig.json'])};
}
function packageHash(){return createHash('sha256').update(fs.readFileSync(path.join(root,archive))).digest('hex')}
function verify(data,beforePackaging=false){
  const {states,p0,cases,required}=records();
  assert.deepEqual(data.build,stamp(),'Runtime or tests changed');
  for(const test of ['center','timing',...suites])assert.ok(data.completed.includes(test),'Missing suite '+test);
  for(const test of required)assert.ok(data.completed.includes(test)||data.browser.includes(test),'Did not execute '+test);
  for(const test of cases)assert.equal(data.integration.filter(n=>n===test).length,1,'Did not execute once: '+test);
  // Check the complete executed inventory, including ordinary flows and
  // non-critical regressions. Never infer coverage from a process exit code.
  for(const [family,names] of [['browser',require('../tests/focused.cjs').browser],['integration',require('../tests/integration.cjs')]]){
    assert.equal(new Set(names).size,names.length,'Duplicate registration in '+family);
    assert.deepEqual(data[family],names,'Missing, unexpected or repeated case in '+family);
  }
  if(beforePackaging)return;
  assert.ok(data.completed.includes('installed'),'Missing installation from delivered archive');
  console.log('Offline coverage · '+p0.size+' P0 · '+data.integration.length+' integration ('+cases.length+' focused) · '+data.browser.length+' browser groups');
  // A new development build may ship to the test directory. Never transfer
  // manual site results to different bytes, even within a single version.
  const live=read('ISSUE_CENTER.md').match(/^\*\*复验构建\*\* · Turndeck (\d+).*?现场复验包 `([a-f0-9]{64})`/m);
  if(!data.zip||live?.[1]!==version||live?.[2]!==data.zip){
    console.log('Live evidence belongs to a different or unverified build.');
    return [...states.keys()];
  }
  // A passing historical row cannot approve a new package. Keep the
  // original reproducer in place and read only this build's observations.
  const current=read('ISSUE_CENTER.md').split('\n## ').find(section=>section.includes(live[0]));
  const observed=new Set(),passed=new Set();
  for(const line of current.split('\n').filter(line=>line.startsWith('| 现场 '))){
    const [,id,result,evidence]=line.match(/^\| 现场 (I\d+) \| (通过|部分|待验) \| ([^|]{12,}) \|$/u)??[];
    assert.ok(states.has(id)&&!observed.has(id)&&!/(已检查|待填写|TODO)/.test(evidence),
      'Missing, duplicate or invalid live observation: '+line);
    observed.add(id);
    if(result==='通过'&&/^(通过|离线通过) · /.test(states.get(id)))passed.add(id);
  }
  return [...states.keys()].filter(id=>!passed.has(id));
}
module.exports={records,stamp,verify,suites,proof,packageHash,archive};
if(require.main===module){
  try{
    const data=JSON.parse(fs.readFileSync(proof,'utf8'));
    const pending=verify(data);
    assert.equal(data.zip,packageHash(),'Archive changed');
    console.log('Verified offline package · '+data.zip);
    if(pending.length)console.log('Open or real-site evidence pending · '+pending.join(' '));
    console.log('Review live interaction, design and timings separately.');
  }catch(e){console.error(e.message);process.exitCode=1}
}
