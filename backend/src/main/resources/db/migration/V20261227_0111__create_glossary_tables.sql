-- 기본 용어를 묶음으로 나눠 여러 게임이 함께 쓴다. 방에서 등록한 용어는 여기에 넣지 않는다.
CREATE TABLE glossary_packs (
    pack_id text PRIMARY KEY CHECK (pack_id ~ '^[a-z0-9_]+$'),
    -- 뒤로 갈수록 범위가 좁다. 같은 말이 여러 묶음에 있으면 좁은 쪽을 쓴다.
    layer text NOT NULL CHECK (layer IN ('COMMON', 'GENRE', 'MECHANIC', 'GAME', 'MAP'))
);

CREATE TABLE glossary_terms (
    -- 방에서 등록한 용어의 ID(t_1)와 겹치지 않게 d_로 시작한다.
    term_id text PRIMARY KEY CHECK (term_id ~ '^d_[a-z0-9_]+$'),
    pack_id text NOT NULL REFERENCES glossary_packs (pack_id),
    -- 앞뒤 공백이 다르면 같은 말로 보지 못해 좁은 묶음이 이기지 못한다.
    source_text text NOT NULL CHECK (source_text ~ '^[^[:space:]](.*[^[:space:]])?$'),
    source_lang text NOT NULL CHECK (source_lang IN ('ko', 'en', 'ja', 'zh')),
    meaning text,
    -- 번역이 글자가 아닌 용어가 하나라도 있으면 그 묶음을 쓰는 방을 만들 수 없다.
    -- 빈 번역이나 모르는 언어 코드는 오류 없이 용어만 빠지므로 여기서 막는다.
    -- strict가 없으면 {"en": ["cover"]} 같은 배열이 통과한다.
    translations jsonb NOT NULL CHECK (
        jsonb_typeof(translations) = 'object'
        AND translations <> '{}'::jsonb
        AND translations - ARRAY['ko', 'en', 'ja', 'zh'] = '{}'::jsonb
        AND NOT jsonb_path_exists(translations, 'strict $.* ? (@.type() != "string" || @ like_regex "^\\s*$")')
    ),
    CHECK (NOT translations ? source_lang),
    UNIQUE (pack_id, source_lang, source_text)
);

-- map이 비어 있으면 그 게임의 모든 맵에서 쓴다.
CREATE TABLE game_pack_links (
    link_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game text NOT NULL CHECK (game ~ '^[^[:space:]]+$'),
    map text CHECK (map ~ '^[^[:space:]]+$'),
    pack_id text NOT NULL REFERENCES glossary_packs (pack_id),
    UNIQUE (game, map, pack_id)
);

-- UNIQUE는 빈 map끼리 다른 값으로 보므로 따로 막는다.
CREATE UNIQUE INDEX game_pack_links_all_maps ON game_pack_links (game, pack_id)
    WHERE map IS NULL;
