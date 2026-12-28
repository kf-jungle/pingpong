-- 퇴장한 참여자와 방을 삭제한 뒤에도 외부 정리 결과를 확인해야 하므로 외래 키를 두지 않는다.
CREATE TABLE room_cleanup_jobs (
    room_id text NOT NULL,
    participant_id text NOT NULL,
    room_ended boolean NOT NULL,
    redis_done boolean NOT NULL DEFAULT false,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '5 seconds',
    PRIMARY KEY (room_id, participant_id)
);

CREATE INDEX room_cleanup_due ON room_cleanup_jobs (next_attempt_at);
