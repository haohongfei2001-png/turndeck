// Keep local builds available while checking a single immutable candidate.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),review=require('./review.cjs');
const root=path.resolve(__dirname,'..');
require('./center.cjs');
if(process.exitCode)process.exit(process.exitCode);
const baseline=arg=>{
  const dir=arg&&fs.realpathSync(arg);
  assert.ok(dir&&dir!==fs.realpathSync(path.join(root,'extension')),'npm run verify -- /path/to/previous/unpacked-extension [approved-visual]');
  for(const f of ['manifest.json','content.js','session.js','page.css'])assert.ok(fs.statSync(path.join(dir,f)).isFile());
  return dir;
};
const previous=baseline(process.argv[2]),visual=process.argv[3]?baseline(process.argv[3]):previous;
// Resolve the same installed test browser for every suite, including
// upgrade and installation, when the pinned Mac cache entry is absent.
const executable=require('./browser-path.cjs')();
if(executable)process.env.CHROMIUM_PATH=executable;
const node=process.execPath,data={platform:process.platform,node:process.version,completed:[],browser:[],integration:[]};
const failures=[];
function run(name,command,...args){
  const start=Date.now();
  console.log('['+name+']');
  const result=spawnSync(command,args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
  process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||'');
  if(result.error)throw result.error;
  // Suites run in separate processes with disposable profiles. Preserve a
  // failure, but still exercise the independent paths on these exact bytes.
  // Build, unit checks and any input change remain hard stops.
  if(result.status!==0&&review.suites.includes(name)){
    failures.push(name);
    console.error('Failed '+name+' (exit '+result.status+')');
    return;
  }
  assert.equal(result.status,0,'Failed '+name);
  if(name==='browser'||name==='integration'){
    const prefix=name==='browser'?'CHECKED · ':'PASS · ';
    data[name]=result.stdout.split('\n').filter(s=>s.startsWith(prefix)).map(s=>s.slice(prefix.length));
  }
  console.log('Completed '+name+' in '+((Date.now()-start)/1000).toFixed(1)+' s');
  data.completed.push(name);
}
fs.rmSync(review.proof,{force:true});
run('build',node,require.resolve('typescript/bin/tsc'),'-p','.');
data.build=review.stamp();
run('center',node,'--test','tests/center.test.cjs');
run('timing',node,'--test','tests/performance.test.cjs','tests/history-measure.test.cjs');
for(const suite of review.suites){
  run(suite,node,'tests/'+suite+'.cjs',...(suite==='upgrade'||suite==='draft-writes'?[previous]:suite==='design'?[visual]:[]));
  assert.deepEqual(review.stamp(),data.build,'Inputs changed during '+suite);
}
assert.equal(failures.length,0,'Failed suites: '+failures.join(', '));
review.verify(data,true);
run('package','python3','scripts/package.py');
assert.deepEqual(review.stamp(),data.build);
data.zip=review.packageHash();
run('installed',node,'tests/installed.cjs',review.archive);
assert.equal(review.packageHash(),data.zip,'Archive changed during install');
assert.deepEqual(review.stamp(),data.build,'Inputs changed during install');
const pending=review.verify(data);
fs.writeFileSync(review.proof+'.tmp',JSON.stringify(data,null,2)+'\n');
fs.renameSync(review.proof+'.tmp',review.proof);
console.log('Offline checks only · '+data.zip+' · see issue center for live verification',pending);
