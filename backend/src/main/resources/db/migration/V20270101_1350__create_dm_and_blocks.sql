-- DM에는 서버 명단이 없어 참여자를 따로 적는다. 대화방 자체는 channels 한 줄이다.
CREATE TABLE dm_members (
    channel_id text NOT NULL REFERENCES channels (channel_id) ON DELETE CASCADE,
    user_id text COLLATE "C" NOT NULL REFERENCES users (user_id),
    -- 숨긴 시각을 남겨야 그 뒤에 온 메시지로 목록에 다시 올릴 수 있다.
    hidden_at timestamptz,
    PRIMARY KEY (channel_id, user_id)
);
CREATE INDEX dm_members_user ON dm_members (user_id);

-- 같은 두 사람의 1:1 대화방은 하나만 둔다. friendships와 같은 순서로 정렬해 저장한다.
CREATE TABLE dm_pairs (
    channel_id text PRIMARY KEY,
    user_low_id text COLLATE "C" NOT NULL,
    user_high_id text COLLATE "C" NOT NULL,
    UNIQUE (user_low_id, user_high_id),
    CHECK (user_low_id < user_high_id),
    -- 두 사람이 참여자 명단과 달라지지 않게 한다.
    FOREIGN KEY (channel_id, user_low_id) REFERENCES dm_members (channel_id, user_id)
        ON DELETE CASCADE,
    FOREIGN KEY (channel_id, user_high_id) REFERENCES dm_members (channel_id, user_id)
        ON DELETE CASCADE
);

-- 차단은 방향이 있다. 서로 차단하면 두 줄이며 한쪽만 해제해도 다른 쪽은 남는다.
CREATE TABLE user_blocks (
    blocker_id text COLLATE "C" NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    blocked_id text COLLATE "C" NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);
CREATE INDEX user_blocks_blocked ON user_blocks (blocked_id);
