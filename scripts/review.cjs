// The acceptance record lives in the issue center. No separate status file.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const runtime=n=>fs.readFileSync(path.join(__dirname,'../extension',n));
const version=Number(require('../extension/manifest.json').version_name);
function records(issues,tasks){
  const result=new Map();
  for(let i=124;i<=137;i++){
    const id='I'+i,anchor='td-i'+i;
    const rows=issues.split('\n').filter(s=>s.startsWith('| <a name="'+anchor+'"></a>'+id+' · '));
    assert.equal(rows.length,1,id+' 需要唯一问题记录');
    const row=rows[0].split('|').map(s=>s.trim());
    assert.ok(row.length===5&&row[2]&&row[3]&&!row[4],id+' 缺少反例或状态');
    const links=tasks.split('\n').filter(s=>s.startsWith('| ['+id+'](ISSUE_CENTER.md#'+anchor+') · '));
    assert.ok(links.length===1&&links[0].includes('TD-')&&links[0].includes('](tests/'),id+' 缺少唯一任务或联验入口');
    result.set(id,row[3]);
  }
  assert.equal(issues.match(/^\*\*复验构建\*\* · .+$/gm)?.length,1,'需要唯一复验构建');
  return result;
}
function verify(){
  const read=name=>fs.readFileSync(path.join(__dirname,'../'+name+'_CENTER.md'),'utf8');
  const issues=read('ISSUE'),rows=records(issues,read('TASK'));
  const pending=[];
  for(const [id,state] of rows){
    const proof=state.match(/^(通过|排除) · (.+)$/u);
    if(!proof||/^(待|未|TODO|TBD|实测环境与实际结果|对照条件和证据)/iu.test(proof[2])||
       (proof[1]==='排除'&&!['I134','I135','I136'].includes(id)))pending.push(id);
  }
  const hash=createHash('sha256');
  for(const name of ['manifest.json','session.js','page.css','content.js','options.html','options.js'])
    hash.update(name).update(createHash('sha256').update(runtime(name)).digest());
  const stamp=version+' / '+hash.digest('hex');
  console.log('复验构建 · '+stamp);
  if(pending.length)console.log('未结或缺证 · '+pending.join(' '));
  if(version<7)return;
  assert.ok(!pending.length,'第七版专项未完成，见 ISSUE_CENTER.md');
  const previous=issues.match(/^\*\*复验构建\*\* · (\d+) \/ ([a-f0-9]{64})$/m);
  // A completed milestone remains historical after replacement. Do not
  // re-label its evidence or use it for the current build's regression run.
  if(previous&&Number(previous[1])>=7&&Number(previous[1])<version)return;
  assert.ok(previous&&previous[1]+' / '+previous[2]===stamp,'缺少同一构建的复验证据');
}
module.exports={records,verify};
if(require.main===module){
  try{verify()}catch(error){console.error(error.message);process.exitCode=1}
}
