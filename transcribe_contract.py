"""Transcribe 1 is a separate API, never a Cloud STT model identifier."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

class TranscribeRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    mode: Literal['VERBATIM','SMART'] = 'VERBATIM'
    location: Literal['us','eu'] = 'us'
    audio: str = Field(default='',max_length=27_000_000)
    sample: str = Field(default='',max_length=100)
    gcs_uri: str = Field(default='',max_length=1500)
    mime: Literal['audio/wav','audio/mpeg','audio/flac','audio/ogg','audio/mp4'] = 'audio/wav'
    language_codes: list[str] = Field(default_factory=list,max_length=5)
    vocabulary: list[str] = Field(default_factory=list,max_length=1000)
    word_timestamp: bool = False
    diarization: bool = False
    source_text: str = Field(default='',max_length=64000)

class TranscribeJob(TranscribeRequest):
    request_id: str = Field(min_length=16,max_length=80,pattern=r'^[A-Za-z0-9_-]+$')
