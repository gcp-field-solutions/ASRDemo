"""Small CAS record store: owner + upstream ID only, no audio or transcript."""
import json
import os
from urllib.parse import quote
import google.auth
from google.auth.transport.requests import AuthorizedSession
from fastapi import HTTPException

def session():
    credentials,_=google.auth.default(scopes=['https://www.googleapis.com/auth/cloud-platform'])
    return AuthorizedSession(credentials)

def url(job):
    location=os.getenv('TRANSCRIBE_STORE_URI','').rstrip('/')
    if not location.startswith('gs://'):raise HTTPException(503,'长转写需要配置独立任务存储 TRANSCRIBE_STORE_URI；短音频可使用同步转写。')
    bucket,_,prefix=location[5:].partition('/')
    return bucket,prefix+'/'+job+'.json'

def read(job):
    bucket,name=url(job)
    with session() as s:r=s.get(f'https://storage.googleapis.com/storage/v1/b/{bucket}/o/{quote(name,safe="")}',params={'alt':'media'},timeout=45)
    if r.status_code==404:return None
    if not r.ok:raise HTTPException(503,'任务存储暂时不可用，请稍后查询原任务。')
    return r.json()

def write(job,data,create=False):
    bucket,name=url(job)
    params={'uploadType':'media','name':name}
    if create:params['ifGenerationMatch']='0'
    with session() as s:r=s.post(f'https://storage.googleapis.com/upload/storage/v1/b/{bucket}/o',params=params,data=json.dumps(data),headers={'Content-Type':'application/json'},timeout=45)
    if r.status_code==412:return False
    if not r.ok:raise HTTPException(503,'任务路由保存失败。请保留本页，勿重复创建收费任务。')
    return True
