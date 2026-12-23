import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const create=vm.runInNewContext(readFileSync(new URL('../static/demo-tasks.js',import.meta.url),'utf8')+';createDemoTaskStore');
function memory(){let value='[]',writes=0;return {getItem:()=>value,setItem(_key,next){value=next;writes++;},get writes(){return writes;}};}

test('completion reaches subscribers without opening any result view',()=>{
  const store=create();const seen=[];store.subscribe(rows=>seen.push(rows[0]?.state));
  store.start({id:'one',workspace:'a',title:'test'});store.update('one',{state:'ok'});
  assert.equal(seen.at(-1),'ok');assert.equal(store.get('one').state,'ok');
});
test('external completion broadcasts to every view without echo-writing storage',()=>{
  const storage=memory(),one=create({storage}),two=create({storage});
  one.start({id:'one',jobId:'a'.repeat(32),workspace:'transcribe',title:'test'});two.merge();
  const seen=[];two.subscribe(rows=>seen.push(rows[0]?.state));
  one.update('one',{state:'ok'});const writes=storage.writes;
  assert.equal(two.merge(),true);assert.equal(seen.at(-1),'ok');assert.equal(storage.writes,writes);
  assert.equal(two.merge(),false);
});
test('merge before late progress or query error preserves completed state and still notifies',()=>{
  const storage=memory(),one=create({storage}),two=create({storage});
  one.start({id:'one',jobId:'b'.repeat(32),workspace:'transcribe',title:'test'});two.merge();
  const seen=[];two.subscribe(rows=>seen.push(rows[0]?.state));one.update('one',{state:'ok'});
  two.update('one',{state:'loading'});two.update('one',{state:'paused',summary:'late network error'});
  assert.equal(two.get('one').state,'ok');assert.equal(seen.at(-1),'ok');
});
test('pause can resume the same task without a second creation',()=>{
  const store=create();store.start({id:'one',workspace:'a',title:'test'});
  store.update('one',{state:'paused'});store.update('one',{state:'loading'});store.update('one',{state:'ok'});
  assert.equal(store.list().length,1);assert.equal(store.get('one').state,'ok');
});
test('temporary synthesis records are not persisted as recoverable background jobs',()=>{
  const storage=memory(),store=create({storage});store.start({id:'one',workspace:'a',title:'test'});
  assert.equal(JSON.parse(storage.getItem()).length,0);
  assert.equal(create({storage}).list().length,0);
});
