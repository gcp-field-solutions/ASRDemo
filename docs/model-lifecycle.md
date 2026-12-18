# Model lifecycle / 模型生命周期 / モデルのライフサイクル

核查 / Checked: **2026-12-18**. [Demo 页面 / Open page](/models).

GA/Preview describes launch stage, independently of deprecation. “Not before” is a lower bound, not a promised shutdown date. “Unannounced” means no official date was found, never “will not retire”. Cloud and Developer API lifecycles differ. This is a dated documentation snapshot, not a live availability probe.

GA/Preview 与弃用状态分开记录；“不早于”并非确定关停日；“未公布”不等于永不下架。Cloud 与 Developer API 分开核对。此表是有日期的文档快照，不代表账号实测。

| Model | API | Stage | Status | Retirement | Replacement | Integrated | Notes / 官方依据 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `chirp_3` | Cloud Speech-to-Text V2 | GA | active | Unannounced / 未公布 | — | Yes | 模型 GA；custom prompt 为 Preview。分离支持 Recognize / Batch，不支持 Streaming；流式词级时间戳不支持。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/models/chirp-3) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/release-notes) |
| `chirp_2` | Cloud Speech-to-Text V2 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `chirp` | Cloud Speech-to-Text V2 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `telephony` | Cloud Speech-to-Text V2 / V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `telephony_short` | Cloud Speech-to-Text V2 / V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `chirp_telephony` | Cloud Speech-to-Text V2 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `medical_dictation` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `medical_conversation` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `latest_long` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `latest_short` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `video` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `phone_call` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `command_and_search` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `default` | Cloud Speech-to-Text V1 | GA | active | Unannounced / 未公布 | — | Yes | 未查到官方公布的退役日期；旧 API/旧模型不等于已下架。语言、区域、功能阶段单独核对。 [Source 1](https://docs.cloud.google.com/speech-to-text/docs/release-notes) [Source 2](https://docs.cloud.google.com/speech-to-text/docs/transcription-model) |
| `gemini-transcribe-1` | Gemini platform · GenerateContent / Interactions | GA | active | Unannounced / 未公布 | — | Yes | 新增 /transcribe，独立 Gemini platform 接口；逐字/Smart、词级时间戳、说话人、语音改稿与 GCS 后台长音频。Smart 整理、语音改稿及 3+ 人分离为 Experimental；未公布下架日期。 [Source 1](https://docs.cloud.google.com/gemini/platform/models/gemini/transcribe-1) |

## 本轮更新 / Updates

- 保留 Chirp 3 默认模型；官方尚未给本表 Cloud STT 模型公布退役日，明确显示“未公布”。
- 修正 Chirp 3 分离能力说明：同步与批量均可，流式不支持；拒绝流式发送不支持的分离/词级时间戳参数。
- Gemini Transcribe 1 已 GA，属于 Gemini platform，不能当 Cloud STT 模型 ID 使用。

数据真源 / Source of truth: `static/model-lifecycle.json`; schema: `docs/model-lifecycle.schema.json`. Update JSON, this document and affected model labels together after checking official sources.
