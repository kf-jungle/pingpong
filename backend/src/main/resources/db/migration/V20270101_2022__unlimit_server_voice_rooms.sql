-- 임시방은 정원이 필수이고 서버 음성방은 정원 없이 운영한다.
ALTER TABLE rooms ALTER COLUMN capacity DROP NOT NULL,
                  ADD COLUMN recruitment_game text;
UPDATE rooms SET capacity = NULL,
                 recruitment_game = CASE WHEN recruitment_title IS NOT NULL THEN game END
WHERE voice_channel_id IS NOT NULL;
ALTER TABLE rooms
    ADD CONSTRAINT voice_room_capacity CHECK ((voice_channel_id IS NULL) = (capacity IS NOT NULL)),
    ADD CONSTRAINT voice_recruitment_game CHECK (recruitment_title IS NOT NULL OR recruitment_game IS NULL);
