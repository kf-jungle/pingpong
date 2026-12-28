-- PP-13은 동의 철회와 동시에 참여자의 샘플 ID를 비운다. 변경 전 ID를 같은 트랜잭션에 남긴다.
CREATE TABLE voice_revocations (
    sample_id text PRIMARY KEY REFERENCES voice_uploads(sample_id) ON DELETE CASCADE
);

CREATE FUNCTION queue_voice_revocation() RETURNS trigger AS $$
BEGIN
    INSERT INTO voice_revocations(sample_id)
        SELECT sample_id FROM voice_uploads
        WHERE sample_id=OLD.voice_sample_id AND NOT deleted
          AND ((owner_type='GUEST' AND owner_id=OLD.guest_id)
            OR (owner_type='MEMBER' AND owner_id=OLD.user_id))
        ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER voice_revoked AFTER UPDATE OF voice_sample_consent ON participants
FOR EACH ROW WHEN (OLD.voice_sample_consent AND NOT NEW.voice_sample_consent
    AND OLD.voice_sample_id IS NOT NULL AND OLD.left_at IS NULL)
EXECUTE FUNCTION queue_voice_revocation();

-- 게스트는 마지막 방이 비는 즉시 만료한다. 회원도 사용 중에는 임시 기한을 연장한다.
CREATE FUNCTION voice_sample_available(v voice_uploads) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT NOT v.deleted
       AND NOT EXISTS (SELECT FROM voice_revocations r WHERE r.sample_id=v.sample_id)
       AND CASE
         WHEN NOT EXISTS (SELECT FROM voice_sample_rooms g WHERE g.sample_id=v.sample_id)
           THEN v.purge_at>now()
         ELSE (v.owner_type='MEMBER' AND v.purge_at>now()) OR EXISTS (
           SELECT FROM voice_sample_rooms g JOIN participants a ON a.room_id=g.room_id
           WHERE g.sample_id=v.sample_id AND a.left_at IS NULL)
       END
$$;
