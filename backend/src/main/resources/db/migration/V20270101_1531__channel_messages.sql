-- 동일 채널의 전송만 직렬화한다. 마지막 글을 삭제해도 순번은 되돌리지 않는다.
CREATE TABLE channel_message_heads (
    channel_id text PRIMARY KEY REFERENCES channels ON DELETE CASCADE,
    last_seq bigint NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

CREATE TABLE messages (
    message_id text PRIMARY KEY DEFAULT 'm_' || replace(gen_random_uuid()::text, '-', ''),
    channel_id text NOT NULL REFERENCES channels ON DELETE CASCADE,
    channel_seq bigint NOT NULL CHECK (channel_seq > 0),
    author_id text NOT NULL REFERENCES users (user_id),
    client_message_id text NOT NULL CHECK (length(client_message_id) BETWEEN 1 AND 128),
    body text,
    lang text NOT NULL CHECK (lang IN ('ko', 'en', 'ja', 'zh')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    deleted_at timestamptz,
    CHECK ((deleted_at IS NULL) = (body IS NOT NULL)),
    UNIQUE (channel_id, channel_seq),
    UNIQUE (channel_id, author_id, client_message_id)
);
