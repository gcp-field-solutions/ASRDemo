'use strict';

// Contract: metadata only; results stay with their workspace. Only real server
// jobs survive navigation. Every accepted mutation notifies all subscribers.
function createDemoTaskStore({storage=null, key='demo-background-tasks-v1', now=()=>Date.now()}={}) {
  const tasks=new Map(), listeners=new Set();
  const terminal=new Set(['ok','error','stopped']);
  const snapshot=()=>[...tasks.values()].map(task=>({...task})).sort((a,b)=>b.created-a.created);
  const emit=()=>listeners.forEach(listener=>listener(snapshot()));
  function persist(){
    try{storage?.setItem(key,JSON.stringify(snapshot().filter(task=>task.jobId).slice(0,30)));}catch(_){}
  }
  function accept(task){
    if(!task || typeof task.id!=='string' || !['loading','paused','ok','error','stopped'].includes(task.state))return false;
    const old=tasks.get(task.id);
    if(old && (terminal.has(old.state) || (old.updated||0)>(task.updated||0)))return false;
    if(old && JSON.stringify(old)===JSON.stringify(task))return false;
    tasks.set(task.id,{...task});return true;
  }
  function merge(){
    let changed=false;
    try{const saved=JSON.parse(storage?.getItem(key)||'[]');if(Array.isArray(saved))for(const task of saved.slice(0,30)){if(/^[a-f0-9]{32}$/.test(task.jobId))changed=accept(task)||changed;}}catch(_){}
    if(changed)emit(); // Receiving a storage event must not echo-write it.
    return changed;
  }
  function update(id, patch){
    merge();const old=tasks.get(id);if(!old)return;
    const next={...old,...patch,id,updated:now()};
    if(accept(next)){persist();emit();}return tasks.get(id);
  }
  function start({id,workspace,title,testId='',jobId='',state='loading',summary=''}){
    merge();id=id||globalThis.crypto.randomUUID();
    if(tasks.has(id))return id;
    tasks.set(id,{id,workspace,title,testId,jobId,state,summary,created:now(),updated:now()});persist();emit();return id;
  }
  merge();
  return {start,update,merge,list:snapshot,get:id=>tasks.get(id),subscribe(listener){listeners.add(listener);listener(snapshot());return()=>listeners.delete(listener);}};
}

if(typeof window!=='undefined'){
  let storage;try{storage=window.localStorage;}catch(_){}
  const store=createDemoTaskStore({storage});window.DemoTasks=store;
  const requests=new Set(), results=new Map(), budgets=new Map();
  window.addEventListener('storage',()=>store.merge());
  function node(tag,text){const el=document.createElement(tag);if(text)el.textContent=text;return el;}
  const trigger=node('button','消息'),count=node('span','0'),panel=node('dialog'),heading=node('h2','任务与消息'),close=node('button','关闭'),list=node('div');
  trigger.id='task-toggle';trigger.className='task-toggle secondary';trigger.type='button';trigger.append(count);trigger.setAttribute('aria-haspopup','dialog');
  panel.id='task-center';panel.setAttribute('aria-label','任务与消息');panel.append(heading,close,node('p','普通生成与结果仅保留在本页；后台转写可查询原任务。'),list);
  document.querySelector('header')?.append(trigger);document.body.append(panel);
  trigger.onclick=()=>panel.showModal();close.onclick=()=>panel.close();
  store.subscribe(tasks=>{
    count.textContent=String(tasks.length);trigger.classList.toggle('working',tasks.some(t=>t.state==='loading'));
    trigger.setAttribute('aria-label',`消息，${tasks.length} 条任务`);list.replaceChildren();
    if(!tasks.length)list.append(node('p','暂无任务。生成或转写后，可在这里查看状态。'));
    for(const task of tasks.slice(0,30)){
      const row=node('article'),label={loading:'进行中',paused:'已停止等待 / 待查询',ok:'已完成',error:'失败',stopped:'已停止接收'}[task.state];
      row.className='task-entry';row.append(node('strong',task.title+' · '+label),node('p',task.summary));
      const view=node('button',task.jobId?'查看 / 查询结果':'返回任务');view.className='secondary';
      view.onclick=()=>{panel.close();if(task.jobId){if(location.pathname==='/transcribe'){window.dispatchEvent(new CustomEvent('demo:open-task',{detail:task}));}else location.href='/transcribe#task='+encodeURIComponent(task.jobId);}else window.dispatchEvent(new CustomEvent('demo:open-task',{detail:task}));};row.append(view);list.append(row);
    }
  });
  // Query only existing jobs. No creation or paid retry occurs in this service.
  async function check(task){
    if(requests.has(task.id)||task.state!=='loading')return;
    if(!budgets.has(task.id))budgets.set(task.id,Date.now());
    if(Date.now()-budgets.get(task.id)>20*60*1000){store.update(task.id,{state:'paused',summary:'已等待 20 分钟，可稍后恢复查询原任务。'});return;}
    requests.add(task.id);
    try{
      const response=await fetch('/api/transcribe/jobs/'+encodeURIComponent(task.jobId),{signal:AbortSignal.timeout(30000)});
      const data=await response.json();if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'后台查询失败，可稍后恢复。');
      store.merge();const current=store.get(task.id);if(current?.state!=='loading')return;
      if(data.status==='completed'){results.set(task.id,data);store.update(task.id,{state:'ok',summary:'后台转写完成，可查看或导出。'});}
      else if(['failed','cancelled','canceled'].includes(data.status))store.update(task.id,{state:'error',summary:data.message||'云端任务未完成。'});
      else if(['submission_uncertain','submitting'].includes(data.status))store.update(task.id,{state:'paused',summary:data.message||'提交尚未确认，请查询原任务，不要重新提交。'});
    }catch(error){store.update(task.id,{state:'paused',summary:error.message});}
    finally{requests.delete(task.id);}
  }
  store.result=id=>results.get(id);
  store.query=async id=>{
    const task=store.get(id);if(!task?.jobId)return;
    if(task.state==='ok'&&!results.has(id)){
      const r=await fetch('/api/transcribe/jobs/'+encodeURIComponent(task.jobId),{signal:AbortSignal.timeout(30000)});const d=await r.json();
      if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:'结果暂不可读取。');
      if(d.status==='completed')results.set(id,d);return d;
    }
    if(task.state==='paused'){budgets.delete(id);}if(task.state==='paused')store.update(id,{state:'loading',summary:'正在查询原后台任务…'});
    await check(store.get(id));return results.get(id);
  };
  const recover=()=>{store.merge();for(const task of store.list())if(task.jobId&&task.state==='loading')check(task);};
  window.addEventListener('focus',recover);document.addEventListener('visibilitychange',()=>{if(!document.hidden)recover();});
  let timer=setInterval(recover,5000);recover();
  window.addEventListener('pagehide',()=>clearInterval(timer));
  window.addEventListener('pageshow',event=>{if(event.persisted){timer=setInterval(recover,5000);recover();}});
  window.addEventListener('beforeunload',event=>{
    if(store.list().some(t=>!t.jobId&&t.state==='loading')){event.preventDefault();event.returnValue='';}
  });
}
