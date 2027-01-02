ALTER TABLE messages ADD COLUMN edited_at timestamptz;

-- 채팅 조회 및 감사 이벤트에서 삭제 원문을 읽지 않는다.
CREATE TABLE deleted_message_contents (
    message_id text PRIMARY KEY REFERENCES messages ON DELETE CASCADE,
    body text NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX deleted_message_expiry ON deleted_message_contents(expires_at);

-- PP-116 인계 대기. 같은 삭제를 다시 전달할 때도 조치 ID는 유지한다.
CREATE TABLE pending_message_deletions (
    action_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id text UNIQUE NOT NULL REFERENCES messages ON DELETE CASCADE,
    server_id text NOT NULL,
    channel_id text NOT NULL,
    actor_user_id text NOT NULL,
    target_user_id text NOT NULL,
    applied_at timestamptz NOT NULL
);
