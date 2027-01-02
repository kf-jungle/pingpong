-- 마이크가 꺼져 있어 아직 샘플과 연결되지 않은 방도 삭제와 함께 대기를 끝낸다.
CREATE OR REPLACE FUNCTION forget_auto_voice_consent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE users SET auto_voice_consent_at=NULL
      WHERE user_id=OLD.user_id AND auto_voice_consent_at IS NOT NULL;
    UPDATE participants SET auto_voice_pending=false
      WHERE user_id=OLD.user_id AND left_at IS NULL AND auto_voice_pending;
    RETURN NULL;
END;
$$;
