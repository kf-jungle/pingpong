CREATE TABLE servers (
    server_id text PRIMARY KEY DEFAULT 's_' || replace(gen_random_uuid()::text, '-', ''),
    name text NOT NULL CHECK (name ~ '[^[:space:]]'),
    owner_user_id text NOT NULL REFERENCES users (user_id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 서버에 들어온 사람을 한 줄씩 적는다. 서버 주인도 넣는다.
-- 채널마다 명단을 두지 않는다. 나간 사람이 한 채널에 남아 계속 읽는 일을 막는다.
CREATE TABLE server_members (
    server_id text NOT NULL REFERENCES servers (server_id),
    user_id text NOT NULL REFERENCES users (user_id),
    joined_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (server_id, user_id)
);
CREATE INDEX server_members_user ON server_members (user_id);
-- 주인은 모든 권한을 항상 가지므로 명단에서 빠질 수 없다. 두 테이블이 서로를 가리켜 커밋할 때 검사한다.
ALTER TABLE servers ADD FOREIGN KEY (server_id, owner_user_id)
    REFERENCES server_members (server_id, user_id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE channel_categories (
    category_id text PRIMARY KEY DEFAULT 'cat_' || replace(gen_random_uuid()::text, '-', ''),
    server_id text NOT NULL REFERENCES servers (server_id),
    name text NOT NULL CHECK (name ~ '[^[:space:]]'),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (server_id, category_id)
);

-- 메시지는 서버 채널과 DM을 가리지 않고 channel_id 하나를 가리킨다.
CREATE TABLE channels (
    channel_id text PRIMARY KEY DEFAULT 'c_' || replace(gen_random_uuid()::text, '-', ''),
    -- DM은 서버에 속하지 않으므로 비운다.
    server_id text REFERENCES servers (server_id),
    category_id text,
    -- DM은 참여자의 이름으로 보여 주므로 비울 수 있다.
    name text CHECK (name ~ '[^[:space:]]'),
    type text NOT NULL CHECK (type IN ('text', 'voice', 'announcement', 'direct', 'group')),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((server_id IS NULL) = (type IN ('direct', 'group'))),
    CHECK (server_id IS NULL OR name IS NOT NULL),
    CHECK (server_id IS NOT NULL OR category_id IS NULL),
    -- 다른 서버의 카테고리에는 넣을 수 없다.
    FOREIGN KEY (server_id, category_id) REFERENCES channel_categories (server_id, category_id)
);
CREATE INDEX channels_server ON channels (server_id);
