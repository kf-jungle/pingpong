-- 합성에 성공한 사실만 보관하고 음성이나 모델의 특징값은 저장하지 않는다.
ALTER TABLE voice_uploads
    ADD COLUMN clone_ready boolean NOT NULL DEFAULT false,
    ADD COLUMN preview_attempts integer NOT NULL DEFAULT 0;
