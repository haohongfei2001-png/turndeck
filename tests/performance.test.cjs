const test = require('node:test');
const assert = require('node:assert/strict');
const {stats, inspect, bounded} = require('./performance.cjs');

test('two long stalls survive a good P95 and a throttled control clock', () => {
  const switchReady=stats([...Array(38).fill(20),2000,2000]);
  assert.deepEqual(switchReady,{n:40,p50:20,p95:20,max:2000,
    spikes:[{sample:39,ms:2000},{sample:40,ms:2000}]});
  for(const period of [1000/60,null])
    assert.deepEqual(inspect({switchReady},period),['switchReady spike']);
});

test('first open is distinct from an already loaded switch', () => {
  const cold={turns:450,openRead:270,openWrite:340};
  assert.deepEqual(inspect(cold,1000/60),[]);
  assert.deepEqual(inspect({...cold,firstDistant:270},1000/60),['firstDistant spike']);
  assert.deepEqual(inspect({...cold,openWrite:410},null),['openWrite spike']);
});

test('ordinary timing warnings need a stable clock and separate workloads', () => {
  const input={streamKeyReady:stats([25]),visibleKeyReady:stats([70])};
  assert.deepEqual(inspect(input,null),[]);
  assert.deepEqual(inspect(input,1000/60),['visibleKeyReady']);
  const drag={dragFrames:stats([9,9]),dragHandler:stats([5,5]),gapsOver1_5Frames:0};
  assert.deepEqual(inspect(drag,1000/60),[]);
  assert.deepEqual(inspect(drag,1000/120),['drag']);
});

test('missing or corrupt samples are never reported as fast', () => {
  for(const samples of [[],[10,NaN],[undefined],[-1],[Infinity]])
    assert.throws(()=>stats(samples),/invalid samples/);
});

test('a stopped frame clock reports its phase and allows the next run', async () => {
  let stage='starting';
  await assert.rejects(bounded(()=>{
    stage='frame clock';
    return new Promise(()=>{});
  },20,()=>stage),/No result within 20 ms at frame clock/);
  assert.equal(await bounded(()=>42,1000,()=> 'next'),42);
});

test('a quick frame callback cannot mask late or missing presentation',()=>{
  const run=times=>({switchReady:stats([12,13]),presentation:{switch:{
    expected:2,reported:times.length,observed:times.length?stats(times):null
  }}});
  assert.deepEqual(inspect(run([40,48]),16.7),[]);
  assert.deepEqual(inspect(run([40,56]),16.7),['switch presentation']);
  assert.deepEqual(inspect(run([]),16.7),['switch presentation incomplete']);
  assert.deepEqual(inspect(run([32,280]),null),['switch presentation spike']);
});

test('queue, handler and approximate remainder belong to the same observed event',()=>{
  const {presentation}=require('./performance.cjs');
  const samples=Array.from({length:18},(_,i)=>({sample:i+1,duration:32,queue:15,handler:8}));
  samples.unshift({sample:21,duration:72,queue:2,handler:71},
                  {sample:19,duration:56,queue:4,handler:6});
  const result=presentation({expected:21,samples});
  assert.deepEqual(result.p95Event,{sample:19,total:56,queue:4,handler:6,afterApprox:46});
  assert.deepEqual(result.worstEvent,{sample:21,total:72,queue:2,handler:71,afterApprox:0});
  assert.deepEqual(inspect({presentation:{switch:result}},16.7),
    ['switch presentation incomplete','switch presentation']);
  assert.deepEqual(presentation({expected:40,samples:[]}),{expected:40,reported:0,observed:null});
});
