-- 방 용어를 등록한 게임에서만 쓰게 한다. 비어 있으면 어느 게임에서나 쓴다.
ALTER TABLE room_terms ADD COLUMN game text CHECK (game ~ '^[^[:space:]]+$');
-- 서버 음성방은 게임을 고르지 않은 방이라 비워 둔다.
UPDATE room_terms t SET game = r.game FROM rooms r
WHERE r.room_id = t.room_id AND r.voice_channel_id IS NULL;

-- 게임마다 같은 말을 다르게 번역할 수 있다. 빈 게임끼리도 같은 값으로 본다.
ALTER TABLE room_terms DROP CONSTRAINT room_terms_room_id_source_lang_source_text_key;
ALTER TABLE room_terms ADD UNIQUE NULLS NOT DISTINCT (room_id, game, source_lang, source_text);

-- 방이 끝나도 남겨 다른 방에서 불러오는 용어집. 주인은 회원 한 명이거나 서버 하나다.
CREATE TABLE glossary_sets (
    glossary_set_id text PRIMARY KEY DEFAULT 'gs_' || replace(gen_random_uuid()::text, '-', ''),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40 AND name ~ '[^[:space:]]'),
    user_id text REFERENCES users (user_id),
    server_id text REFERENCES servers (server_id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (num_nonnulls(user_id, server_id) = 1)
);
CREATE INDEX glossary_sets_by_user ON glossary_sets (user_id);
CREATE INDEX glossary_sets_by_server ON glossary_sets (server_id);

-- 방 용어를 그대로 옮긴 것이라 열의 뜻과 규칙이 room_terms와 같다.
CREATE TABLE glossary_set_terms (
    glossary_set_id text NOT NULL REFERENCES glossary_sets (glossary_set_id) ON DELETE CASCADE,
    game text CHECK (game ~ '^[^[:space:]]+$'),
    source_text text NOT NULL CHECK (source_text ~ '^[^[:space:]](.*[^[:space:]])?$'),
    source_lang text NOT NULL CHECK (source_lang IN ('ko', 'en', 'ja', 'zh')),
    meaning text,
    translations jsonb NOT NULL CHECK (
        jsonb_typeof(translations) = 'object' AND translations <> '{}'::jsonb
    ),
    CHECK (NOT translations ? source_lang),
    UNIQUE NULLS NOT DISTINCT (glossary_set_id, game, source_lang, source_text)
);
