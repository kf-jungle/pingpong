-- 동의를 철회하면 이 방에서 교체하기 전의 녹음도 같은 트랜잭션에서 차단한다.
CREATE OR REPLACE FUNCTION queue_voice_revocation() RETURNS trigger AS $$
BEGIN
    INSERT INTO voice_revocations(sample_id)
        SELECT v.sample_id
        FROM voice_uploads v
        WHERE NOT v.deleted
          AND ((v.owner_type = 'GUEST' AND v.owner_id = OLD.guest_id)
            OR (v.owner_type = 'MEMBER' AND v.owner_id = OLD.user_id))
          AND (v.sample_id = OLD.voice_sample_id OR EXISTS (
              SELECT 1 FROM voice_sample_rooms g
              WHERE g.sample_id = v.sample_id AND g.room_id = OLD.room_id
          ))
        ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
