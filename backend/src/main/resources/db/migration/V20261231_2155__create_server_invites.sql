-- 지우거나 만료된 초대(410)와 없는 초대(404)를 구분하려고 끝난 줄도 남긴다.
CREATE TABLE server_invites (
    code text PRIMARY KEY CHECK (code ~ '^[A-Za-z0-9_-]+$'),
    server_id text NOT NULL REFERENCES servers (server_id),
    created_by text NOT NULL REFERENCES users (user_id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- 비어 있으면 지울 때까지 쓸 수 있다.
    expires_at timestamptz,
    revoked_at timestamptz
);
-- 한 사람은 서버마다 링크를 하나만 둔다. 새로 만들면 앞 링크를 먼저 끝낸다.
CREATE UNIQUE INDEX server_invites_active ON server_invites (server_id, created_by)
    WHERE revoked_at IS NULL;
