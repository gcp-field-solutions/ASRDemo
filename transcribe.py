"""Gemini Transcribe 1 synchronous and background adapters (multi-region REP)."""
import base64
import hashlib
import os
from pathlib import Path
import re
import secrets
import threading
import time
from urllib.parse import quote

import google.auth
from google.auth.transport.requests import AuthorizedSession
from fastapi import APIRouter, HTTPException, Request, Response
from transcribe_contract import TranscribeRequest, TranscribeJob
import transcribe_store as store

router=APIRouter(prefix='/api/transcribe')
ROOT=Path(__file__).resolve().parent
COOKIE='transcribe_owner'
call_lock=threading.Lock()

def endpoint(location,interactions=False):
    project=os.getenv('GOOGLE_CLOUD_PROJECT','').strip()
    if not project:raise HTTPException(503,'请配置 GOOGLE_CLOUD_PROJECT 与 ADC。')
    host=f'https://aiplatform.{location}.rep.googleapis.com'
    return (f'{host}/v1beta1/projects/{project}/locations/{location}/interactions' if interactions else
            f'{host}/v1/projects/{project}/locations/{location}/publishers/google/models/gemini-transcribe-1:generateContent')

def cloud(method,url,body=None):
    try:
        credentials,_=google.auth.default(scopes=['https://www.googleapis.com/auth/cloud-platform'])
        with AuthorizedSession(credentials) as session:
            r=session.request(method,url,json=body,headers={'Api-Revision':'2026-05-20'},timeout=300)
    except Exception:raise HTTPException(504,'转写服务通信中断。后台任务可能已提交；请勿连续重复创建。') from None
    if not r.ok:
        hint={400:'请检查模式、音频格式及互斥选项。',403:'请检查项目权限，并确认调用的运行服务身份可以读取音频对象。',404:'模型、区域或云端任务不可用。',429:'配额不足，请稍后再试。'}
        if r.status_code==400 and 'outside' in r.text and 'endpoint' in r.text:
            raise HTTPException(400,'音频所在 Cloud Storage 桶必须位于所选 us/eu 端点的区域范围；请换用对应区域的音频。')
        raise HTTPException(502,f'Transcribe 1 返回 {r.status_code}。'+hint.get(r.status_code,'上游服务暂时不可用。'))
    return r.json()

def validate(r):
    if r.mode=='SMART' and (r.word_timestamp or r.diarization):raise HTTPException(400,'Smart 整理/语音改稿不能与词级时间戳或说话人分离同时使用。')
    if r.source_text and r.mode!='SMART':raise HTTPException(400,'原稿只用于 Smart 语音改稿。')
    if len(r.source_text.encode())>64000:raise HTTPException(400,'原稿最多 64 KB UTF-8。')
    if any(not re.fullmatch(r'[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*',v) for v in r.language_codes):raise HTTPException(400,'语言代码格式无效。留空表示自动检测。')
    if any(len(v)>200 or not v.strip() for v in r.vocabulary):raise HTTPException(400,'词汇提示每项 1–200 字符，最多 1000 项。')
    if sum(bool(v) for v in [r.sample,r.audio,r.gcs_uri])!=1:raise HTTPException(400,'请仅选择一个音频来源：样例、上传或 GCS 文件。')
    if r.gcs_uri and not re.fullmatch(r'gs://[a-z0-9][a-z0-9._-]+/[^\s?#]+',r.gcs_uri):raise HTTPException(400,'请输入有效 gs://bucket/object 音频地址。')

def audio_part(r,preview=False):
    if r.gcs_uri:return {'fileData':{'fileUri':r.gcs_uri,'mimeType':r.mime}}
    if r.sample:
        if not re.fullmatch(r'[A-Za-z0-9_-]+\.wav',r.sample):raise HTTPException(400,'样例名称无效。')
        path=ROOT/'sample_assets'/'audio'/r.sample
        if not path.is_file():raise HTTPException(404,'音频样例不存在。')
        raw=path.read_bytes();mime='audio/wav'
    else:
        try:raw=base64.b64decode(r.audio,validate=True)
        except Exception:raise HTTPException(400,'音频编码无效。') from None
        mime=r.mime
    if not raw or len(raw)>20_000_000:raise HTTPException(400,'内联音频应非空且小于 20 MB；长音频请使用 GCS 后台任务。')
    return {'inlineData':{'data':'<音频数据已省略>' if preview else base64.b64encode(raw).decode(),'mimeType':mime}}

def config(r):
    result={'mode':r.mode}
    if r.language_codes:result['languageCodes']=r.language_codes
    if r.vocabulary:result['customVocabulary']=r.vocabulary
    if r.word_timestamp:result['wordTimestamp']=True
    if r.diarization:result['diarization']=True
    if r.source_text:result['sourceText']=r.source_text
    return result

def build(r,preview=False):
    validate(r)
    return {'contents':[{'role':'user','parts':[audio_part(r,preview)]}],
            'generationConfig':{'audioTranscriptionConfig':config(r)}}

def seconds(value):
    if value is None:return None
    if isinstance(value,dict):return float(value.get('seconds',0))+float(value.get('nanos',0))/1e9
    try:return float(str(value).removesuffix('s'))
    except ValueError:return None

def parse(data):
    parts=[]
    for candidate in data.get('candidates',[]):parts.extend(candidate.get('content',{}).get('parts',[]))
    segments=[];words=[]
    for p in parts:
        tx=p.get('audioTranscription') or p.get('audio_transcription') or {}
        text=p.get('text') or tx.get('text','')
        language=tx.get('languageCode') or tx.get('language_code','')
        speaker=tx.get('speakerLabel') or tx.get('speaker_label','')
        if text:segments.append({'text':text,'language':language,'speaker':speaker})
        for w in tx.get('words',[]):words.append({'word':w.get('word',''),'start':seconds(w.get('startOffset',w.get('start_offset'))),'end':seconds(w.get('endOffset',w.get('end_offset'))),'speaker':w.get('speakerLabel') or w.get('speaker_label') or speaker,'language':language})
    return {'text':'\n'.join(x['text'] for x in segments),'segments':segments,'words':words,'model':'gemini-transcribe-1'}

@router.get('/config')
def catalog(request:Request,response:Response):
    token=request.cookies.get(COOKIE,'')
    if not re.fullmatch('[a-f0-9]{64}',token):token=secrets.token_hex(32)
    response.set_cookie(COOKIE,token,httponly=True,samesite='strict',secure=request.url.scheme=='https',max_age=7*86400)
    return {'model':'gemini-transcribe-1','stage':'GA','retirement_date':None,
            'configured':bool(os.getenv('GOOGLE_CLOUD_PROJECT')),
            'background_configured':bool(os.getenv('TRANSCRIBE_STORE_URI')),
            'samples':sorted(p.name for p in (ROOT/'sample_assets'/'audio').glob('*.wav'))}

@router.post('/preview')
def preview(r:TranscribeRequest,background:bool=False):return {'endpoint':endpoint(r.location,background),'request':background_body(r) if background else build(r,True)}

@router.post('/recognize')
def recognize(r:TranscribeRequest):
    body=build(r)
    if not call_lock.acquire(False):raise HTTPException(409,'已有转写运行中，请等待完成。')
    try:result=parse(cloud('POST',endpoint(r.location),body))
    finally:call_lock.release()
    if not result['text']:raise HTTPException(502,'服务没有返回可用转写，请检查音频内容。')
    return result

def owner(request):
    token=request.cookies.get(COOKIE,'')
    if not re.fullmatch('[a-f0-9]{64}',token):raise HTTPException(401,'请先打开转写工作台。')
    return hashlib.sha256(token.encode()).hexdigest()

def background_body(r):
    validate(r)
    if not r.gcs_uri:raise HTTPException(400,'长音频后台任务需要 GCS 音频地址。上传音频请使用同步转写。')
    mode=({'type':'smart',**({'source_text':r.source_text} if r.source_text else {})} if r.mode=='SMART' else
          {'type':'verbatim',**({'timestamp_granularities':['word']} if r.word_timestamp else {}),**({'diarization_mode':'speaker'} if r.diarization else {})})
    cfg={'mode':mode}
    if r.language_codes:cfg['language_codes']=r.language_codes
    if r.vocabulary:cfg['custom_vocabulary']=r.vocabulary
    return {'model':'gemini-transcribe-1','background':True,'store':True,
            'input':[{'type':'user_input','content':[{'type':'audio','uri':r.gcs_uri,'mime_type':r.mime}]}],
            'generation_config':{'transcription_config':cfg}}

def parse_interaction(data):
    segments=[];words=[]
    for step in data.get('steps',[]):
        if step.get('type')!='model_output':continue
        for c in step.get('content',[]):
            if c.get('text'):segments.append({'text':c['text'],'speaker':c.get('speaker',''),'language':c.get('language_code','')})
            for a in c.get('annotations',[]):
                if a.get('type')=='word_info':words.append({'word':a.get('word') or a.get('text',''),'start':seconds(a.get('start_offset')),'end':seconds(a.get('end_offset')),'speaker':a.get('speaker',''),'language':a.get('language_code','')})
    return {'text':'\n'.join(x['text'] for x in segments),'segments':segments,'words':words,'model':'gemini-transcribe-1'}

@router.post('/jobs')
def create_job(r:TranscribeJob,request:Request):
    body=background_body(r);who=owner(request)
    job=hashlib.sha256((who+':'+r.request_id).encode()).hexdigest()[:32]
    fingerprint=hashlib.sha256(r.model_dump_json(exclude={'request_id'}).encode()).hexdigest()
    record={'owner':who,'location':r.location,'fingerprint':fingerprint,'upstream_id':'','created':time.time(),'state':'submitting'}
    if not store.write(job,record,True):
        old=store.read(job)
        if not old or old.get('fingerprint')!=fingerprint:raise HTTPException(409,'此提交编号已用于其他输入。')
        return {'job_id':job,'status':old['state']}
    try:
        data=cloud('POST',endpoint(r.location,True),body)
        if not data.get('id'):raise HTTPException(502,'上游没有返回任务 ID，请勿连续重试。')
        record.update(upstream_id=data['id'],state='in_progress');store.write(job,record)
    except Exception:
        record['state']='submission_uncertain';store.write(job,record);raise
    return {'job_id':job,'status':record['state']}

@router.get('/jobs/{job}')
def job_status(job:str,request:Request):
    if not re.fullmatch('[a-f0-9]{32}',job):raise HTTPException(404,'任务不存在。')
    data=store.read(job)
    if not data or data.get('owner')!=owner(request):raise HTTPException(404,'此浏览器没有这个任务。')
    if data['created']+7*86400<time.time():raise HTTPException(410,'任务查询期已超过 7 天，请使用已导出的转写。')
    if not data.get('upstream_id'):return {'job_id':job,'status':data['state'],'message':'提交未确认。请联系部署者核对上游任务，不要自动重新生成。'}
    result=cloud('GET',endpoint(data['location'],True)+'/'+quote(data['upstream_id'],safe=''))
    state=result.get('status','in_progress')
    return {'job_id':job,'status':state,**(parse_interaction(result) if state=='completed' else {}),
            'message':'后台转写未完成。' if state not in {'failed','cancelled'} else '云端转写失败，请检查存储权限、音频和配额。'}

@router.get('/submissions/{request_id}')
def find_submission(request_id:str,request:Request):
    if not re.fullmatch('[A-Za-z0-9_-]{16,80}',request_id):raise HTTPException(400,'提交编号无效。')
    job=hashlib.sha256((owner(request)+':'+request_id).encode()).hexdigest()[:32]
    data=store.read(job)
    if not data:raise HTTPException(404,'暂未找到任务路由。请先核对网络与上游，再决定是否重新提交。')
    return {'job_id':job,'status':data['state']}
