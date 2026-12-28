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
  const files=new Map([[source,master]]);
  for(const key of targets){
    const n=key+'.md';
    let s=read(n);
    assert.match(s,/^# Turndeck \d+(?= |\r?\n)/,'Missing current title in '+n);
    s=s.replace(/^# Turndeck \d+/,'# Turndeck '+v);
    assert.ok(master.includes(n)&&s.includes('DEVELOPMENT_CENTER.md'),'Unassigned center: '+n);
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
  // Check concrete contradictions. Meaning and product choices remain with the developer.
  const days=master.match(/未发稿默认在本机保留 (\d+) 天/)?.[1];
  assert.ok(days&&Number(days)>0,'Check retention in product definition');
  for(const [n,s] of files)if(n.endsWith('.md')){
    const current=s.split('<!-- evidence -->')[0];
    assert.doesNotMatch(current,/(?:同时|并行)(?:开发|维护).{0,20}(?:两条|多个版本|版和第)|另开旧版开发线/,'Conflicting development lines in '+n);
    for(const m of current.matchAll(/(?:未发稿|草稿|普通稿)[^。\n]{0,35}?(?:保留|保存)\s*(\d+)\s*天/g))
      assert.equal(m[1],days,'Retention conflict in '+n);
    assert.doesNotMatch(s,/<!-- (?:to |development:)/,'AI must edit the affected sections directly: '+n);
  }
  for(const [fileName,needle] of [
    ['extension/session.js','const ttl = '+days+' * 24 * 60 * 60 * 1000'],
    ['extension/options.html','保留 '+days+' 天'],['extension/options.js','for '+days+' days'],
    ['src/content.ts','Date.now()+'+days+'*86400000'],['tests/restart.cjs','-'+days+'*86400000'],
    ['README.md','保留 '+days+' 天'],['DESIGN_CENTER.md','保留 '+days+' 天']])
    assert.ok(read(fileName).includes(needle),'Check retention in '+fileName);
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
    throw Error('Review version metadata with npm run center:sync: '+changes.map(([n])=>n).join(', '));
  for(const [n,s] of changes){fs.writeFileSync(file(n),s);console.log('Updated '+n)}
  if(!changes.length)console.log('Turndeck rules and version agree.');
}catch(e){console.error(e.message);process.exitCode=1}
