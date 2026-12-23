import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Run the real recovery/rendering functions. A completed cache hit deliberately
// emits no store event: selecting history must still hydrate the whole view.
const source=readFileSync(new URL('../static/transcribe.js',import.meta.url),'utf8');
const recovery=source.slice(source.indexOf('async function poll(id)'),source.indexOf("$('form').onsubmit"));
function fixture(query){
  const result={status:'completed',text:'Saved transcript',words:[]};
  const task={id:'saved',jobId:'a'.repeat(32),state:'ok',created:0,summary:'后台转写完成，可查看或导出。'};
  let calls=0;
  const nodes={jobs:{value:task.jobId},message:'已开始新测试。',result:''};
  const context=vm.createContext({nodes,Date,tasks:{
    list:()=>[task],result:()=>result,
    query:async()=>{calls++;return query?query(result):result;},
  }});
  vm.runInContext(`let jobs=[],currentTask=null,busy=false,polling=false,epoch=0;
    const $=id=>nodes[id];
    function renderJobs(){}
    function controls(){}
    function status(message){nodes.message=message;}
    function show(data){nodes.result=data.text;}
    ${recovery}`,context);
  return {nodes,run:code=>vm.runInContext(code,context),get calls(){return calls;}};
}

test('explicitly restoring a completed cached job hydrates status and result without a new task',async()=>{
  const f=fixture();await f.run("poll('"+'a'.repeat(32)+"')");
  assert.equal(f.nodes.result,'Saved transcript');
  assert.equal(f.nodes.message,'后台转写完成，可查看或导出。');
  assert.equal(f.run('busy'),false);assert.equal(f.run('polling'),false);
  assert.equal(f.calls,1);
});

test('a late recovery response cannot overwrite a new test',async()=>{
  let finish;
  const f=fixture(result=>new Promise(resolve=>{finish=()=>resolve(result);}));
  const pending=f.run("poll('"+'a'.repeat(32)+"')");
  f.run("currentTask=null;busy=false;polling=false;status('新测试');");
  finish();await pending;
  assert.equal(f.nodes.result,'');assert.equal(f.nodes.message,'新测试');
  assert.equal(f.run('busy'),false);
});
