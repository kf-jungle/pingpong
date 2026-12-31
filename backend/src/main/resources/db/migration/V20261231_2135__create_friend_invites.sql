-- DM에 남은 초대는 방을 지워도 만료로 표시한다. 방 코드나 DM 내용은 복사하지 않는다.
CREATE TABLE friend_invites (
    invite_id text PRIMARY KEY,
    sender_id text NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    receiver_id text NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    request_id uuid NOT NULL,
    room_id text NOT NULL,
    sender_participant_id text REFERENCES participants (participant_id) ON DELETE SET NULL,
    user_low_id text COLLATE "C",
    user_high_id text COLLATE "C",
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (sender_id, request_id),
    -- 삭제 후 같은 두 사람이 다시 친구가 되어도 예전 초대는 철회된 채로 둔다.
    FOREIGN KEY (user_low_id, user_high_id) REFERENCES friendships (user_low_id, user_high_id)
        MATCH FULL ON DELETE SET NULL,
    CHECK (sender_id <> receiver_id),
    CHECK ((sender_id = user_low_id AND receiver_id = user_high_id)
        OR (sender_id = user_high_id AND receiver_id = user_low_id))
);

CREATE INDEX friend_invites_participant ON friend_invites (sender_participant_id);
CREATE INDEX friend_invites_pair ON friend_invites (user_low_id, user_high_id);
CREATE INDEX friend_invites_receiver ON friend_invites (receiver_id);
