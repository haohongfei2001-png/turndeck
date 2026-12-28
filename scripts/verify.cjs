// Check a single development build against a read-only previous package.
// No production network request, publication, version branch or live profile.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
require('./center.cjs');
if(process.exitCode)process.exit(process.exitCode);
const version=require('../extension/manifest.json').version_name;
const previous=process.argv[2]&&fs.realpathSync(process.argv[2]);
assert.ok(previous&&previous!==fs.realpathSync(path.join(root,'extension')),
  'npm run verify -- /path/to/previous/unpacked-extension');
for(const file of ['manifest.json','content.js','session.js','page.css'])
  assert.ok(fs.statSync(path.join(previous,file)).isFile(),'Missing previous build');
const run=(name,command,...args)=>{
  console.log('\n['+name+']');
  const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Failed '+name+' ('+(result.signal||result.status)+')');
};
const node=process.execPath;
run('build',node,require.resolve('typescript/bin/tsc'),'-p','.');
run('center checks',node,'--test','tests/center.test.cjs');
run('timing checks',node,'--test','tests/performance.test.cjs');
for(const suite of ['integration','browser','groups','persistence','options-appearance','daily','reentry','restart','activity','print','upgrade','design','multiline'])
  run(suite,node,'tests/'+suite+'.cjs',...(['upgrade','design'].includes(suite)?[previous]:[]));
if(Number(version)>=7)run('review evidence',node,'scripts/review.cjs');
run('package','python3','scripts/package.py');
console.log('Completed offline verification of Turndeck '+version+'. Review timings separately.');
