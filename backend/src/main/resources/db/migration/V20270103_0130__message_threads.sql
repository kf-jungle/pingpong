ALTER TABLE messages
    ADD COLUMN reply_to_id text REFERENCES messages(message_id),
    ADD COLUMN thread_root_id text REFERENCES messages(message_id),
    ADD COLUMN shared_seq bigint,
    ADD CONSTRAINT thread_share_requires_reply CHECK
        (shared_seq IS NULL OR (thread_root_id IS NOT NULL AND shared_seq >= channel_seq));
CREATE INDEX messages_thread_page ON messages(channel_id,thread_root_id,channel_seq) WHERE deleted_at IS NULL;
CREATE INDEX messages_channel_page ON messages(channel_id,COALESCE(shared_seq,channel_seq))
    WHERE thread_root_id IS NULL OR shared_seq IS NOT NULL;
ALTER TABLE servers ADD COLUMN allow_everyone boolean NOT NULL DEFAULT true;
ALTER TABLE server_members ADD COLUMN mention_mask smallint NOT NULL DEFAULT 7 CHECK (mention_mask BETWEEN 0 AND 7);
-- 역할 배정이 달라져도 재접속 시 새 멤버에게 과거 멘션을 보내지 않는다.
ALTER TABLE messages ADD COLUMN role_audience text[];
