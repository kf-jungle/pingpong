-- 방이 삭제되거나 코드가 바뀌어도 잘못된 초대(404)와 만료된 초대(410)를 구분한다.
CREATE TABLE room_invites (
    code text PRIMARY KEY,
    room_id text REFERENCES rooms (room_id) ON DELETE SET NULL,
    is_link boolean NOT NULL,
    revoked_at timestamptz,
    CHECK (CASE WHEN is_link THEN code ~ '^[A-Za-z0-9_-]+$' AND code !~ '^[0-9]{6}$'
                ELSE code ~ '^[0-9]{6}$' END)
);

CREATE UNIQUE INDEX room_invites_active ON room_invites (room_id, is_link)
    WHERE revoked_at IS NULL;
