-- v1에는 별도 목소리 사용 동의가 없었다. 이전 이력을 동의나 거부로 추정하지 않는다.
ALTER TABLE consent_history
    ADD COLUMN voice_use boolean,
    ADD COLUMN voice_checked boolean;
