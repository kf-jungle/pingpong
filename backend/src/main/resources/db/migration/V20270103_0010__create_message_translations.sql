-- 채팅 번역은 한 번만 만들고 같은 언어로 읽는 사람이 함께 본다.
CREATE TABLE message_translations (
    message_id text NOT NULL REFERENCES messages ON DELETE CASCADE,
    lang text NOT NULL CHECK (lang IN ('ko', 'en', 'ja', 'zh')),
    -- 이미 그 언어로 쓴 글이면 비워 둔다. 다음 사람이 읽을 때 AI 에 다시 묻지 않는다.
    body text CHECK (body ~ '[^[:space:]]'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (message_id, lang)
);

-- 글을 고치거나 지우면 같은 트랜잭션에서 옛 번역도 지운다. 지운 글의 30일 보관본에도 번역은 남지 않는다.
-- 메시지를 고치는 코드마다 번역을 지우게 하면 한 곳만 빠뜨려도 옛 번역이 다시 보인다.
CREATE FUNCTION drop_message_translations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM message_translations WHERE message_id = NEW.message_id;
    RETURN NULL;
END
$$;

CREATE TRIGGER drop_message_translations AFTER UPDATE OF body ON messages
    FOR EACH ROW WHEN (OLD.body IS DISTINCT FROM NEW.body)
    EXECUTE FUNCTION drop_message_translations();
