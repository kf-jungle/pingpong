-- 기존 회원과 참여자는 자동 등록을 켜지 않는다. 방 입장 때 부여하는 권한은 한 번만 쓴다.
ALTER TABLE users ADD COLUMN auto_voice_consent_at timestamptz;
ALTER TABLE participants ADD COLUMN auto_voice_pending boolean NOT NULL DEFAULT false;

CREATE FUNCTION clear_auto_voice_pending() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.auto_voice_pending := false;
    RETURN NEW;
END;
$$;
CREATE TRIGGER clear_auto_voice_pending BEFORE UPDATE OF voice_sample_id, voice_sample_consent, ai_processing_consent ON participants
    FOR EACH ROW WHEN (OLD.auto_voice_pending AND
        (NEW.voice_sample_id IS NOT NULL OR NOT NEW.ai_processing_consent
         OR (OLD.voice_sample_consent AND NOT NEW.voice_sample_consent)))
    EXECUTE FUNCTION clear_auto_voice_pending();

-- 삭제한 목소리를 다음 방에서 다시 녹음하지 않는다.
CREATE FUNCTION forget_auto_voice_consent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE users SET auto_voice_consent_at=NULL
      WHERE user_id=OLD.user_id AND auto_voice_consent_at IS NOT NULL;
    RETURN NULL;
END;
$$;
CREATE TRIGGER forget_auto_voice_consent AFTER DELETE ON account_voices
    FOR EACH ROW EXECUTE FUNCTION forget_auto_voice_consent();
