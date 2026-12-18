import copy
import base64
import pytest
from fastapi import HTTPException
import transcribe as tx
from transcribe_contract import TranscribeRequest as R

def request(**kwargs):return R(audio=base64.b64encode(b'RIFF-audio').decode(),**kwargs)

def test_rep_endpoint_and_mode_boundaries(monkeypatch):
    monkeypatch.setenv('GOOGLE_CLOUD_PROJECT','offline-project')
    assert tx.endpoint('us').startswith('https://aiplatform.us.rep.googleapis.com/')
    assert '/locations/eu/' in tx.endpoint('eu')
    body=tx.build(request(mode='SMART',source_text='Draft note'))
    assert body['generationConfig']['audioTranscriptionConfig']['sourceText']=='Draft note'
    for r in [request(mode='SMART',word_timestamp=True),request(mode='SMART',diarization=True),request(source_text='Draft'),request(language_codes=['../bad'])]:
        with pytest.raises(HTTPException):tx.build(r)
    with pytest.raises(HTTPException):tx.build(R(audio='AAAA',sample='example.wav'))
    with pytest.raises(HTTPException):tx.build(R(sample='../secret.wav'))

def test_actual_rest_parts_preserve_speaker_words_and_language():
    d=tx.parse({'candidates':[{'content':{'parts':[{'text':'Hello','audioTranscription':{'languageCode':'en-US','speakerLabel':'A','words':[{'word':'Hello','startOffset':'0.1s','endOffset':{'seconds':1,'nanos':200000000}}]}}]}}]})
    assert d['text']=='Hello' and d['segments'][0]['speaker']=='A'
    assert d['words'][0]=={'word':'Hello','start':.1,'end':1.2,'speaker':'A','language':'en-US'}

def test_background_schema_includes_smart_or_verbatim_not_both():
    base={'gcs_uri':'gs://offline-bucket/audio.wav'}
    mode=tx.background_body(R(**base,word_timestamp=True,diarization=True))['generation_config']['transcription_config']['mode']
    assert mode=={'type':'verbatim','timestamp_granularities':['word'],'diarization_mode':'speaker'}
    mode=tx.background_body(R(**base,mode='SMART',source_text='Draft'))['generation_config']['transcription_config']['mode']
    assert mode=={'type':'smart','source_text':'Draft'}

def test_idempotency_cross_user_and_restart_resume(client,monkeypatch):
    records={};calls=[]
    def write(key,value,create=False):
        if create and key in records:return False
        records[key]=copy.deepcopy(value);return True
    monkeypatch.setattr(tx.store,'write',write)
    monkeypatch.setattr(tx.store,'read',lambda key:copy.deepcopy(records.get(key)))
    def cloud(method,url,body=None):
        calls.append((method,url))
        if method=='POST':return {'id':'upstream-offline','status':'in_progress'}
        return {'status':'completed','steps':[{'type':'model_output','content':[{'text':'Coffee order','annotations':[{'type':'word_info','text':'Coffee','start_offset':'0s','end_offset':'1s'}]}]}]}
    monkeypatch.setattr(tx,'cloud',cloud);monkeypatch.setenv('GOOGLE_CLOUD_PROJECT','offline-project')
    client.get('/api/transcribe/config');owner=client.cookies.get(tx.COOKIE)
    body={'request_id':'offline-idempotency-v1','gcs_uri':'gs://offline-bucket/audio.wav'}
    first=client.post('/api/transcribe/jobs',json=body);assert first.status_code==200
    job=first.json()['job_id']
    assert client.post('/api/transcribe/jobs',json=body).json()['job_id']==job
    assert sum(m=='POST' for m,_ in calls)==1
    assert client.post('/api/transcribe/jobs',json={**body,'mode':'SMART'}).status_code==409
    assert client.get('/api/transcribe/submissions/'+body['request_id']).json()['job_id']==job
    # All routing state lives in the external store, not an in-process job map.
    assert client.get('/api/transcribe/jobs/'+job).json()['text']=='Coffee order'
    client.cookies.clear();client.get('/api/transcribe/config')
    assert client.get('/api/transcribe/jobs/'+job).status_code==404
    client.cookies.clear();client.cookies.set(tx.COOKIE,owner)
    assert client.get('/api/transcribe/jobs/'+job).json()['words'][0]['word']=='Coffee'

def test_uncertain_submit_is_recorded_and_never_replayed(client,monkeypatch):
    records={}
    def write(k,v,create=False):
        if create and k in records:return False
        records[k]=copy.deepcopy(v);return True
    monkeypatch.setattr(tx.store,'write',write);monkeypatch.setattr(tx.store,'read',lambda k:copy.deepcopy(records.get(k)))
    calls=[]
    def fail(*args):calls.append(True);raise HTTPException(504,'timeout')
    monkeypatch.setattr(tx,'cloud',fail);monkeypatch.setenv('GOOGLE_CLOUD_PROJECT','offline-project')
    client.get('/api/transcribe/config')
    body={'request_id':'offline-uncertain-v1','gcs_uri':'gs://offline-bucket/audio.wav'}
    assert client.post('/api/transcribe/jobs',json=body).status_code==504
    second=client.post('/api/transcribe/jobs',json=body)
    assert second.json()['status']=='submission_uncertain' and len(calls)==1
    assert client.get('/transcribe').status_code==200

def test_region_error_is_actionable_and_does_not_expose_object_path(monkeypatch):
    from types import SimpleNamespace
    calls=[]
    class Session:
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def request(self,*args,**kwargs):
            calls.append(args)
            return SimpleNamespace(ok=False,status_code=400,text="Resource gs://private-example/audio.wav is outside the 'us' endpoint")
    monkeypatch.setattr(tx.google.auth,'default',lambda **kwargs:(None,None))
    monkeypatch.setattr(tx,'AuthorizedSession',lambda credentials:Session())
    with pytest.raises(HTTPException) as error:tx.cloud('POST','https://example.invalid',{})
    assert error.value.status_code==400 and 'us/eu' in error.value.detail
    assert 'private-example' not in error.value.detail and len(calls)==1
