-- 방 참여자 ID는 전역 고유하다. 참여자가 먼저 삭제돼도 임시 샘플이 일반 샘플로 바뀌지 않아야 한다.
ALTER TABLE voice_uploads ADD COLUMN automatic_participant_id text;

-- 기존 보관 조건은 수동 등록에만 적용한다. 자동 등록은 소유자가 남아 있는 다른 방과 무관하다.
CREATE OR REPLACE FUNCTION voice_sample_available(v voice_uploads) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT NOT v.deleted
       AND NOT EXISTS (SELECT FROM voice_revocations r WHERE r.sample_id=v.sample_id)
       AND CASE
         WHEN v.automatic_participant_id IS NOT NULL THEN EXISTS (
           SELECT FROM participants p
           WHERE p.participant_id=v.automatic_participant_id AND p.left_at IS NULL
             AND p.ai_processing_consent AND p.voice_sample_consent AND p.voice_sample_id=v.sample_id
             AND ((v.owner_type='MEMBER' AND v.owner_id=p.user_id)
                OR (v.owner_type='GUEST' AND v.owner_id=p.guest_id))
             AND ((v.clone_ready AND p.voice_clone_on)
                OR (NOT v.clone_ready AND v.expires_at>now()
                    AND (v.preview_attempts=0 OR (v.preview_request IS NOT NULL AND v.preview_after>now())))))
         WHEN NOT EXISTS (SELECT FROM voice_sample_rooms g WHERE g.sample_id=v.sample_id)
           THEN v.purge_at>now()
         ELSE (v.owner_type='MEMBER' AND v.purge_at>now()) OR EXISTS (
           SELECT FROM voice_sample_rooms g JOIN participants a ON a.room_id=g.room_id
           WHERE g.sample_id=v.sample_id AND a.left_at IS NULL)
       END
$$;

-- 기존 버전으로 돌아가거나 다른 경로로 퇴장하더라도 임시 등록을 되살릴 수 없게 한다.
CREATE FUNCTION guard_automatic_voice() RETURNS trigger AS $$
BEGIN
    IF TG_OP='UPDATE' AND OLD.voice_sample_id IS NOT NULL
        AND (NEW.left_at IS NOT NULL OR NOT NEW.voice_sample_consent OR NOT NEW.ai_processing_consent
             OR OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.guest_id IS DISTINCT FROM NEW.guest_id
             OR OLD.voice_sample_id IS DISTINCT FROM NEW.voice_sample_id
             OR (OLD.voice_clone_on AND NOT NEW.voice_clone_on))
        AND EXISTS (SELECT FROM voice_uploads WHERE sample_id=OLD.voice_sample_id
                    AND automatic_participant_id=OLD.participant_id) THEN
        INSERT INTO voice_revocations(sample_id) VALUES (OLD.voice_sample_id) ON CONFLICT DO NOTHING;
        IF NEW.voice_sample_id IS NULL OR NEW.voice_sample_id=OLD.voice_sample_id THEN
            NEW.voice_sample_id := NULL;
            NEW.voice_clone_on := false;
            NEW.voice_sample_consent := false;
        END IF;
    END IF;
    IF NEW.voice_sample_id IS NOT NULL AND EXISTS (
        SELECT FROM voice_uploads WHERE sample_id=NEW.voice_sample_id
          AND automatic_participant_id IS NOT NULL AND automatic_participant_id<>NEW.participant_id
    ) THEN
        RAISE EXCEPTION 'automatic voice belongs to another participant' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER guard_automatic_voice BEFORE INSERT OR UPDATE OF
    voice_sample_id,voice_sample_consent,ai_processing_consent,voice_clone_on,left_at,user_id,guest_id ON participants
    FOR EACH ROW EXECUTE FUNCTION guard_automatic_voice();
