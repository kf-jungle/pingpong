-- 입장 요청과 동의 변경마다 새 행을 남긴다. 음성·발화·토큰·초대 코드는 받지 않는다.
CREATE TABLE consent_history (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id uuid NOT NULL UNIQUE,
    entry_id uuid,
    actor_id text NOT NULL,
    room_id text,
    action text NOT NULL CHECK (action IN ('SPEAK', 'LISTEN', 'SERVER', 'TRANSCRIPT_ON', 'TRANSCRIPT_OFF', 'ROOM_UPDATE')),
    notice_version text,
    terms_accepted boolean,
    terms_checked boolean,
    ai_checked boolean,
    ai_processing boolean NOT NULL,
    voice_sample boolean NOT NULL,
    transcript boolean NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX consent_history_actor_idx ON consent_history (actor_id, room_id, seq);
CREATE INDEX consent_history_age_idx ON consent_history (recorded_at);
