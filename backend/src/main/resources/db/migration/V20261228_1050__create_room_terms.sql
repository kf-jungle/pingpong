-- 방에서 등록하거나 고친 용어다. 그 방에서만 쓰고 기본 용어(glossary_terms)는 바꾸지 않는다.
-- 뜻과 등록자는 워커가 읽는 Redis 용어집에 넣을 칸이 없어 여기에만 남는다.
CREATE TABLE room_terms (
    -- 기본 용어의 ID(d_)와 겹치지 않게 t_로 시작한다.
    term_id text PRIMARY KEY DEFAULT 't_' || replace(gen_random_uuid()::text, '-', ''),
    room_id text NOT NULL REFERENCES rooms (room_id),
    source_text text NOT NULL CHECK (source_text ~ '^[^[:space:]](.*[^[:space:]])?$'),
    source_lang text NOT NULL CHECK (source_lang IN ('ko', 'en', 'ja', 'zh')),
    meaning text,
    -- 방에서 입력한 언어만 담는다. 나머지 언어는 용어집을 합칠 때 기본 용어의 번역을 쓴다.
    translations jsonb NOT NULL CHECK (
        jsonb_typeof(translations) = 'object' AND translations <> '{}'::jsonb
    ),
    created_by text NOT NULL REFERENCES participants (participant_id),
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (NOT translations ? source_lang),
    UNIQUE (room_id, source_lang, source_text)
);
