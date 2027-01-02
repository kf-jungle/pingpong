-- 미발송 원고는 채팅 이력, 최근 대화와 검색에 노출하지 않는다.
CREATE TABLE scheduled_messages (
    scheduled_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id text NOT NULL REFERENCES users ON DELETE CASCADE,
    channel_id text NOT NULL REFERENCES channels ON DELETE CASCADE,
    request_id uuid NOT NULL,
    send_at timestamptz NOT NULL,
    body text,
    file_ids text[] NOT NULL DEFAULT '{}',
    revision integer NOT NULL DEFAULT 1,
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sent','cancelled','failed')),
    finished_at timestamptz,
    UNIQUE(author_id,request_id),
    CHECK ((state='pending') = (finished_at IS NULL)),
    CHECK ((state IN ('pending','failed')) = (body IS NOT NULL))
);
CREATE INDEX scheduled_due ON scheduled_messages(send_at,scheduled_id) WHERE state='pending';
CREATE INDEX scheduled_expiry ON scheduled_messages(finished_at) WHERE finished_at IS NOT NULL;

-- 메시지 버전에 속한 성공한 번역만 검색한다. 수정·삭제한 원문의 번역은 보관하지 않는다.
CREATE TABLE message_search_translations (
    message_id text REFERENCES messages ON DELETE CASCADE,
    lang text NOT NULL CHECK (lang IN ('ko','en','ja','zh')),
    translated_text text NOT NULL,
    PRIMARY KEY(message_id,lang)
);
CREATE FUNCTION clear_message_search_translations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM message_search_translations WHERE message_id=OLD.message_id;
    RETURN NEW;
END $$;
CREATE TRIGGER clear_message_search_translations AFTER UPDATE OF body,edited_at,deleted_at ON messages
    FOR EACH ROW EXECUTE FUNCTION clear_message_search_translations();

CREATE INDEX messages_search_order ON messages(channel_id,created_at DESC,message_id DESC)
    WHERE deleted_at IS NULL AND message_type='TEXT';
ALTER TABLE messages ADD COLUMN attachments jsonb NOT NULL DEFAULT '[]';
