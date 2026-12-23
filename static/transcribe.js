'use strict';
const $=id=>document.getElementById(id);let polling=false,busy=false,epoch=0,result=null,recording=null,micPending=false,micEpoch=0,micFile=null,jobs=[],uncertain='',currentTask=null;const tasks=window.DemoTasks;
try{jobs=JSON.parse(localStorage.getItem('transcribe-jobs')||'[]');uncertain=localStorage.getItem('transcribe-submission')||'';}catch(_){}
function save(){try{localStorage.setItem('transcribe-jobs',JSON.stringify(jobs.slice(-30)));localStorage.setItem('transcribe-submission',uncertain);}catch(_){}}
function status(s,e=false){$('status').textContent=s;$('status').classList.toggle('error',e);}
function controls(){$('jobs').disabled=busy;document.querySelectorAll('#form input,#form select,#form textarea').forEach(el=>el.disabled=busy||!!recording||micPending);modes();for(const id of ['submit','preview','record'])$(id).disabled=busy||!!recording||micPending;$('resume').disabled=busy||(!$('jobs').value&&!uncertain);$('pause').disabled=!polling;$('new-test').disabled=!!recording||micPending;for(const id of ['submit','resume']){$(id).classList.toggle('busy',busy);$(id).setAttribute('aria-busy',String(busy));}$('status').setAttribute('aria-busy',String(busy));}
async function api(path,body){const r=await fetch('/api/transcribe'+path,body?{signal:AbortSignal.timeout(150000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{signal:AbortSignal.timeout(30000)});const d=await r.json();if(!r.ok)throw Error(typeof d.detail==='string'?d.detail:'请求失败，请检查输入。');return d;}
function modes(){for(const s of ['sample','file','mic','gcs'])$(s+'-box').hidden=$('source').value!==s;const smart=$('mode').value==='SMART';$('smart-options').hidden=!smart;$('verbatim-options').hidden=smart;}
$('source').onchange=modes;$('mode').onchange=modes;
const split=s=>s.split(/[\n,，]+/).map(x=>x.trim()).filter(Boolean);
async function read(file){if(!file)throw Error('请先选择或录制音频。');if(file.size>20_000_000)throw Error('上传文件最多 20 MB，长文件请使用 GCS。');return new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result.split(',')[1]);f.onerror=()=>rej(Error('音频读取失败。'));f.readAsDataURL(file);});}
async function body(){const r={mode:$('mode').value,location:$('location').value,language_codes:split($('languages').value),vocabulary:split($('vocabulary').value),word_timestamp:$('mode').value==='VERBATIM'&&$('words').checked,diarization:$('mode').value==='VERBATIM'&&$('diarization').checked,source_text:$('mode').value==='SMART'?$('draft').value:''};const s=$('source').value;if(s==='sample')r.sample=$('sample').value;else if(s==='gcs'){r.gcs_uri=$('gcs').value.trim();r.mime=$('mime').value;}else{const file=s==='mic'?micFile:$('file').files[0];r.audio=await read(file);const ext=(file.name||'recording.wav').split('.').pop().toLowerCase();r.mime={wav:'audio/wav',mp3:'audio/mpeg',flac:'audio/flac',ogg:'audio/ogg',m4a:'audio/mp4'}[ext];if(!r.mime)throw Error('请选择 WAV、MP3、FLAC、OGG 或 M4A。');}return r;}
function renderJobs(selected){$('jobs').replaceChildren(new Option('选择后台任务',''));jobs.forEach((j,i)=>$('jobs').add(new Option(`${i+1} · ${j.mode} · ${j.date}`,j.id)));if(selected)$('jobs').value=selected;controls();}
function show(d){result=d;$('result').value=d.text||'';for(const id of ['txt','json','use-draft'])$(id).disabled=!d.text;$('srt').disabled=!(d.words||[]).some(w=>w.start!=null&&w.end!=null);$('word-table').replaceChildren();for(const w of (d.words||[]).slice(0,500)){const tr=document.createElement('tr');for(const v of [w.word,w.start,w.end,w.speaker,w.language]){const td=document.createElement('td');td.textContent=v??'';tr.append(td);}$('word-table').append(tr);}$('word-count').textContent=`共 ${(d.words||[]).length} 个词；表格最多显示 500 行，JSON 导出保留全部。`;}
$('preview').onclick=async()=>{try{const bg=$('source').value==='gcs'&&$('background').checked;$('payload').textContent=JSON.stringify(await api('/preview?background='+bg,await body()),null,2);$('payload').parentElement.open=true;}catch(e){status(e.message,true);}};
// Background state is owned by the shared task store, not by an open panel.
async function poll(id){
  let task=tasks.list().find(t=>t.jobId===id);
  if(!task){const record=jobs.find(j=>j.id===id);const key=tasks.start({id:'transcribe-'+id,jobId:id,workspace:'transcribe',title:'Transcribe 后台转写',state:'paused',summary:'可查询原任务。'});task=tasks.get(key);}
  ++epoch;currentTask=task.id;busy=true;polling=true;controls();status('正在查询原后台任务…');
  try{
    const data=await tasks.query(task.id);if(currentTask!==task.id)return;
    if(data?.status==='completed')show(data);
    // A cached terminal state emits no change event. Explicit restoration still
    // needs to hydrate status, controls and results from the same task snapshot.
    syncTasks(tasks.list());
  }catch(e){if(currentTask===task.id){busy=false;polling=false;controls();status(e.message,true);}}
}
function syncTasks(all){
  const selected=$('jobs').value;
  for(const t of all)if(t.jobId&&!jobs.some(j=>j.id===t.jobId))jobs.push({id:t.jobId,mode:'后台转写',date:new Date(t.created).toLocaleString()});
  renderJobs(selected);
  const task=all.find(t=>t.id===currentTask);if(!task)return;
  busy=task.state==='loading';polling=busy&&!!task.jobId;status(task.summary||'正在处理…',task.state==='error');
  if(task.state==='ok'&&task.jobId){const data=tasks.result(task.id);if(data)show(data);else tasks.query(task.id).then(d=>{if(currentTask===task.id&&d?.status==='completed')show(d);}).catch(e=>{if(currentTask===task.id)status(e.message,true);});}
  controls();
}
$('form').onsubmit=async e=>{
  e.preventDefault();if(busy||recording||micPending)return;
  if(uncertain){status('上次提交状态未确认，请先恢复查询；不会自动重复提交。',true);return;}
  const run=++epoch;busy=true;controls();status('正在检查音频并提交转写…');
  let taskId;
  try{
    const r=await body();if(run!==epoch)return;
    if($('source').value==='gcs'&&$('background').checked){
      uncertain=crypto.randomUUID();save();const d=await api('/jobs',{...r,request_id:uncertain});
      uncertain='';jobs.push({id:d.job_id,mode:r.mode,date:new Date().toLocaleString()});save();
      taskId=tasks.start({id:'transcribe-'+d.job_id,jobId:d.job_id,workspace:'transcribe',title:'Transcribe 后台转写 · '+r.mode,summary:'云端正在转写，可停止等待后恢复查询。'});
      if(run!==epoch)return;currentTask=taskId;renderJobs(d.job_id);syncTasks(tasks.list());await tasks.query(taskId);
    }else{
      taskId=tasks.start({workspace:'transcribe',title:'Transcribe 音频转写',summary:'正在转写音频…'});currentTask=taskId;
      const data=await api('/recognize',r);
      if(run===epoch)show(data);
      tasks.update(taskId,{state:'ok',summary:'转写完成，可导出结果。'});
    }
  }catch(e){
    if(taskId)tasks.update(taskId,{state:'error',summary:e.message});
    if(run===epoch)status(e.message+(uncertain?' 可点恢复查询核对本次提交。':''),true);
  }finally{
    if(run===epoch){const task=tasks.get(currentTask);busy=task?.state==='loading';polling=busy&&!!task?.jobId;controls();}
  }
};
$('jobs').onchange=controls;
$('resume').onclick=async()=>{
  if(busy)return;
  try{
    if(uncertain){const d=await api('/submissions/'+uncertain);uncertain='';if(!jobs.some(j=>j.id===d.job_id))jobs.push({id:d.job_id,mode:'恢复的任务',date:'原始时间未记录'});save();renderJobs(d.job_id);}
    if($('jobs').value)await poll($('jobs').value);
  }catch(e){status(e.message,true);}
};
$('pause').onclick=()=>{if(currentTask)tasks.update(currentTask,{state:'paused',summary:'已停止等待，云端任务仍可能继续；可恢复查询。'});polling=false;busy=false;controls();};
window.addEventListener('demo:open-task',async event=>{const task=event.detail;if(task.workspace!=='transcribe')return;if(!task.jobId){status('这条消息来自先前的临时测试，结果未持久保存。请使用已导出的文件。');return;}renderJobs(task.jobId);$('history-panel').open=true;await poll(task.jobId);});
$('new-test').onclick=()=>{
  if(recording||micPending)return;++epoch;currentTask=null;polling=false;busy=false;micFile=null;
  $('form').reset();$('file').value='';$('result').value='';$('payload').textContent='';$('jobs').value='';result=null;
  $('word-table').replaceChildren();$('word-count').textContent='';for(const id of ['txt','json','srt','use-draft'])$(id).disabled=true;
  $('record-state').textContent='录音仅在本次测试临时保留。';modes();controls();status('已开始新测试。历史后台任务仍可从消息中明确查看。');
  try{sessionStorage.removeItem('demo-transcribe-draft');}catch(_){}
};
// Migrate metadata only; legacy history must never fill a fresh result pane.
for(const j of jobs)if(j.id)tasks.start({id:'transcribe-'+j.id,jobId:j.id,workspace:'transcribe',title:'Transcribe 历史后台任务',state:'paused',summary:'历史任务，可明确选择后查询。'});
tasks.subscribe(syncTasks);
$('use-draft').onclick=()=>{$('mode').value='SMART';$('draft').value=$('result').value;modes();$('draft').focus();};
function exportFile(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('txt').onclick=()=>exportFile('transcript.txt',result.text,'text/plain;charset=utf-8');$('json').onclick=()=>exportFile('transcript.json',JSON.stringify(result,null,2),'application/json');
function stamp(v){const ms=Math.max(0,Math.round(v*1000));return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');}
$('srt').onclick=()=>{const words=result.words.filter(w=>w.start!=null&&w.end!=null),rows=[];for(let i=0;i<words.length;i+=10){const group=words.slice(i,i+10);rows.push(`${rows.length+1}\n${stamp(group[0].start)} --> ${stamp(group.at(-1).end)}\n${group.map(w=>w.word).join(' ')}\n`);}exportFile('transcript.srt',rows.join('\n'),'text/plain;charset=utf-8');};
$('record').onclick=async()=>{if(micPending||recording)return;const run=++micEpoch;micPending=true;controls();let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});if(run!==micEpoch){stream.getTracks().forEach(t=>t.stop());return;}const ctx=new AudioContext({sampleRate:16000}),source=ctx.createMediaStreamSource(stream),proc=ctx.createScriptProcessor(4096,1,1),mute=ctx.createGain(),chunks=[];mute.gain.value=0;source.connect(proc);proc.connect(mute);mute.connect(ctx.destination);proc.onaudioprocess=e=>{const v=e.inputBuffer.getChannelData(0),pcm=new Int16Array(v.length);for(let i=0;i<v.length;i++)pcm[i]=Math.max(-1,Math.min(1,v[i]))*32767;chunks.push(pcm);};recording={stream,ctx,source,proc,mute,chunks,timer:setTimeout(()=>$('stop-record').click(),60000)};await ctx.resume();$('stop-record').disabled=false;$('record-state').textContent='正在录音，最多 60 秒，点结束后提交。';controls();}catch(e){if(recording)stopRecord();else stream?.getTracks().forEach(t=>t.stop());status(e.name==='NotAllowedError'?'麦克风未获授权，可改用上传音频。':e.message,true);}finally{micPending=false;controls();}};
function stopRecord(){if(!recording)return;const r=recording;recording=null;clearTimeout(r.timer);r.proc.onaudioprocess=null;r.source.disconnect();r.proc.disconnect();r.mute.disconnect();r.stream.getTracks().forEach(t=>t.stop());r.ctx.close();const n=r.chunks.reduce((n,c)=>n+c.length,0),b=new ArrayBuffer(44+n*2),d=new DataView(b),str=(o,s)=>{for(let i=0;i<s.length;i++)d.setUint8(o+i,s.charCodeAt(i));};str(0,'RIFF');d.setUint32(4,36+n*2,true);str(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,r.ctx.sampleRate,true);d.setUint32(28,r.ctx.sampleRate*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);str(36,'data');d.setUint32(40,n*2,true);let offset=44;for(const c of r.chunks)for(const v of c){d.setInt16(offset,v,true);offset+=2;}micFile=new File([b],'recording.wav',{type:'audio/wav'});$('stop-record').disabled=true;$('record-state').textContent=`已录制约 ${(n/r.ctx.sampleRate).toFixed(1)} 秒，可提交转写。`;controls();}
$('stop-record').onclick=stopRecord;window.addEventListener('pagehide',()=>{++epoch;++micEpoch;micPending=false;stopRecord();});
modes();renderJobs();api('/config').then(d=>{$('sample').replaceChildren(...d.samples.map(x=>new Option(x,x)));$('sample').value=d.samples.find(x=>/welcome.*cmn|intro.*cmn|hello.*cmn/.test(x))||d.samples[0];$('background').disabled=!d.background_configured;if(!d.background_configured)$('background').checked=false;status(d.configured?'已就绪。预览不调用模型，点击开始转写才计费。':'服务端尚未配置 Cloud 项目。');controls();
  try{const saved=JSON.parse(sessionStorage.getItem('demo-transcribe-draft')||'null');if(saved)for(const id of draftFields){if(saved[id]===undefined)continue;const el=$(id);if(el.type==='checkbox')el.checked=!!saved[id];else el.value=saved[id];}modes();}catch(_){}
  const requested=location.hash.match(/^#task=([a-f0-9]{32})$/);if(requested)poll(requested[1]);
}).catch(e=>status(e.message,true));
const draftFields=['mode','draft','source','sample','languages','vocabulary','location','gcs','mime','words','diarization'];
window.addEventListener('pagehide',()=>{try{sessionStorage.setItem('demo-transcribe-draft',JSON.stringify(Object.fromEntries(draftFields.map(id=>[id,$(id).type==='checkbox'?$(id).checked:$(id).value]))));}catch(_){}});
