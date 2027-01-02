-- 채널은 마지막 사람이 나간 후에도 남는다. 통화방과 모집 글은 함께 정리한다.
ALTER TABLE rooms
    ADD COLUMN voice_channel_id text REFERENCES channels (channel_id),
    ADD COLUMN recruitment_title text,
    ADD CONSTRAINT voice_room_private CHECK (voice_channel_id IS NULL OR visibility = 'private'),
    ADD CONSTRAINT channel_recruitment CHECK (recruitment_title IS NULL OR
        (voice_channel_id IS NOT NULL AND length(recruitment_title) BETWEEN 1 AND 26));
CREATE UNIQUE INDEX one_room_per_voice_channel ON rooms (voice_channel_id)
    WHERE voice_channel_id IS NOT NULL;
