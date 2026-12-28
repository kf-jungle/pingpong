-- 발화 하나를 수신 언어 하나로 통역한 결과마다 한 줄이다.
-- 음성, 인식한 글, 번역문과 말한 사람은 받지 않는다.
CREATE TABLE interpretation_quality (
    event_id text PRIMARY KEY,
    room_id text NOT NULL REFERENCES rooms (room_id),
    utterance_id text NOT NULL,
    source_lang text NOT NULL CHECK (source_lang IN ('ko', 'en', 'ja', 'zh')),
    target_lang text NOT NULL CHECK (target_lang IN ('ko', 'en', 'ja', 'zh')),
    speech_ended_at timestamptz NOT NULL,
    endpoint_detected_at timestamptz NOT NULL,
    stt_ms integer CHECK (stt_ms >= 0),
    translation_ms integer CHECK (translation_ms >= 0),
    tts_ms integer CHECK (tts_ms >= 0),
    total_ms integer CHECK (total_ms >= 0),
    result text NOT NULL CHECK (result IN ('interpreted', 'original', 'live', 'skipped')),
    failed_stage text CHECK (failed_stage IN ('stt', 'translation', 'tts')),
    recorded_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX interpretation_quality_room_idx ON interpretation_quality (room_id);
