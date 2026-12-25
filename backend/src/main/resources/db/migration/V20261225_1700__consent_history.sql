-- 입장 요청과 동의 변경마다 새 행을 남긴다. 음성·발화·토큰·초대 코드는 받지 않는다.
-- 게스트 이력은 24시간 뒤 만료 시각을 두고, 회원 이력은 expires_at을 비워 유지한다.
CREATE TABLE consent_history (
    seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id uuid NOT NULL UNIQUE,
    entry_id uuid,
    actor_id text NOT NULL,
    room_id text,
    action text NOT NULL CHECK (action IN ('SPEAK', 'SERVER', 'TRANSCRIPT_ON', 'TRANSCRIPT_OFF', 'ROOM_UPDATE')),
    notice_version text,
    terms_accepted boolean,
    terms_checked boolean,
    ai_checked boolean,
    ai_processing boolean NOT NULL,
    voice_sample boolean NOT NULL,
    transcript boolean NOT NULL,
    expires_at timestamptz,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX consent_history_actor_idx ON consent_history (actor_id, room_id, seq);
CREATE INDEX consent_history_expires_idx ON consent_history (expires_at)
    WHERE expires_at IS NOT NULL;
