// Source of shared rules: DEVELOPMENT_CENTER.md. No network or npm dependencies.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), source='DEVELOPMENT_CENTER.md';
const file=n=>path.join(root,n);
function read(n){
  assert.ok(fs.lstatSync(file(n)).isFile(),'Expected regular file: '+n);
  return fs.readFileSync(file(n),'utf8');
}
function once(text,pattern,replacement,name){
  assert.equal([...text.matchAll(pattern)].length,1,'Missing or duplicate '+name);
  return text.replace(pattern,()=>replacement);
}
function plan(){
  const master=read(source);
  const v=master.match(/^# Turndeck (0|[1-9]\d*) 开发中心\r?\n/)?.[1];
  assert.ok(v&&Number(v)<=65535,'Check the title of '+source);
  const build=v+'.0.0';
  for(const h of ['产品宪法','产品定义','版本顶替与更新','开发规范']){
    assert.ok(master.includes('\n## '+h+'\n'),'Missing section: '+h);
  }
  const targets=new Set(['README','AGENTS','DESIGN_CENTER','AESTHETIC_CENTER','PERFORMANCE_CENTER','ISSUE_CENTER','TASK_CENTER']);
  for(const name of fs.readdirSync(root))
    if(name!==source&&name.endsWith('_CENTER.md'))targets.add(name.slice(0,-3));
  const parts=new Map([...targets].map(n=>[n,[]]));
  let group,body;
  for(const line of master.split(/\r?\n/)){
    if(/^<!-- to\b/.test(line)){
      const m=line.match(/^<!-- to ([A-Z_]+(?: [A-Z_]+)*) -->$/);
      assert.ok(!group&&m,'Invalid or nested routing instruction: '+line);
      group=m[1].split(' ');body=[];
      assert.equal(group.length,new Set(group).size,'Duplicate target: '+line);
      for(const n of group)assert.ok(parts.has(n),'Unknown target: '+n);
    }else if(line.startsWith('<!-- /to')){
      assert.ok(group&&line==='<!-- /to -->'&&body.join('\n').trim(),'Invalid end or empty rule');
      for(const n of group)parts.get(n).push(body.join('\n').trim());
      group=null;
    }else if(group)body.push(line);
  }
  assert.ok(!group,'Unclosed routing instruction');
  const files=new Map([[source,master]]);
  for(const [key,rules] of parts){
    const n=key+'.md';
    assert.ok(rules.length,'Unassigned center: '+n);
    let s=read(n);
    assert.match(s,/^# Turndeck \d+(?= |\r?\n)/,'Missing current title in '+n);
    s=s.replace(/^# Turndeck \d+/,'# Turndeck '+v);
    const begin='<!-- development:begin -->',end='<!-- development:end -->';
    assert.equal(s.split(begin).length,2,'Check sync start in '+n);
    assert.equal(s.split(end).length,2,'Check sync end in '+n);
    const block=[begin,'[开发中心](DEVELOPMENT_CENTER.md) · 同步规则',...rules,end].join('\n\n');
    s=once(s,/<!-- development:begin -->[\s\S]*?<!-- development:end -->/g,block,n);
    if(key==='README'){
      assert.ok(s.includes('Turndeck-')&&/Turndeck-\d+\.zip/.test(s),'Missing package name');
      s=s.replace(/Turndeck-\d+\.zip/g,'Turndeck-'+v+'.zip');
    }
    if(key==='TASK_CENTER'){
      // Never convert historical results into evidence for a newer release.
      const prior=s.match(/^\*\*Turndeck (\d+) 开发版\*\*/m)?.[1];
      assert.ok(prior&&Number(prior)<=Number(v),'Invalid version in build evidence');
      const label=prior===v?'以下记录按实际构建和验证范围使用。':
        'Turndeck '+v+' 待实测。下方为 Turndeck '+prior+' 的历史对照，不能作为本版通过依据。';
      s=once(s,/^<!-- evidence -->[^\n]*/gm,'<!-- evidence --> '+label,n);
    }
    files.set(n,s);
  }
  // Preserve unrelated lockfile fields, dependency versions and formatting.
  for(const n of ['extension/manifest.json','package.json','package-lock.json']){
    const original=read(n),data=JSON.parse(original);
    assert.ok(/^\d+\.0\.0$/.test(data.version)&&parseInt(data.version,10)<=Number(v),'Conflicting version in '+n);
    data.version=build;
    let next=original.replace(/"version"\s*:\s*"[^"]+"/,'"version": "'+build+'"');
    if(n==='extension/manifest.json'){
      data.version_name=v;
      next=next.replace(/"version_name"\s*:\s*"[^"]+"/,'"version_name": "'+v+'"');
    }
    if(n==='package-lock.json'){
      data.packages[''].version=build;
      next=next.replace(/("packages"\s*:\s*\{\s*""\s*:\s*\{[^{}]*?"version"\s*:\s*)"[^"]+"/,(_,p)=>p+'"'+build+'"');
    }
    assert.deepEqual(JSON.parse(next),data,'Check metadata layout in '+n);
    files.set(n,next);
  }
  require('./review.cjs').records(files.get('ISSUE_CENTER.md'),files.get('TASK_CENTER.md'));
  // Validate the prospective pages before touching files, including routed links.
  for(const [n,s] of files)if(n.endsWith('.md')){
    for(const [,dest] of s.matchAll(/\]\(([^)\s]+)\)/g)){
      if(/^https?:/.test(dest))continue;
      const [f,anchor]=dest.split('#'),ref=f||n;
      assert.ok(fs.existsSync(file(ref)),n+' → '+dest);
      if(anchor&&files.has(ref)){
        const page=files.get(ref);
        const headings=[...page.matchAll(/^#+ (.+)$/gm)].map(m=>m[1].trim().replace(/[^\p{L}\p{N}_ -]/gu,'').toLowerCase().replaceAll(' ','-'));
        assert.ok(headings.includes(anchor)||page.includes('<a name="'+anchor+'"'),n+' → '+dest);
      }
    }
  }
  return [...files].filter(([n,s])=>read(n)!==s);
}
try{
  const args=require.main===module?process.argv.slice(2):[];
  assert.ok(!args.length||args.length===1&&args[0]==='--write','Usage: node scripts/center.cjs [--write]');
  const changes=plan();
  if(changes.length&&!args.length)
    throw Error('Run npm run center:sync and review: '+changes.map(([n])=>n).join(', '));
  for(const [n,s] of changes){fs.writeFileSync(file(n),s);console.log('Updated '+n)}
  if(!changes.length)console.log('Turndeck rules and version agree.');
}catch(e){console.error(e.message);process.exitCode=1}
