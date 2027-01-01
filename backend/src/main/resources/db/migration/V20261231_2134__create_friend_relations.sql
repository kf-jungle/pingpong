-- 응답 대기 중에만 방향이 있다. 역방향 요청도 같은 사용자 쌍으로 본다.
CREATE TABLE friend_requests (
    request_id text PRIMARY KEY,
    sender_id text COLLATE "C" NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    receiver_id text COLLATE "C" NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK (sender_id <> receiver_id)
);
CREATE UNIQUE INDEX friend_requests_pair ON friend_requests
    (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id));
CREATE INDEX friend_requests_sent ON friend_requests(sender_id);
CREATE INDEX friend_requests_received ON friend_requests(receiver_id);

CREATE TABLE friendships (
    user_low_id text COLLATE "C" NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    user_high_id text COLLATE "C" NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (user_low_id, user_high_id),
    CHECK (user_low_id < user_high_id)
);
CREATE INDEX friendships_high ON friendships(user_high_id);
