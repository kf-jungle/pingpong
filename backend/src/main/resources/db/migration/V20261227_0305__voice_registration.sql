ALTER TABLE voice_uploads
    ADD COLUMN recognition_attempts integer NOT NULL DEFAULT 0,
    ADD COLUMN preview_after timestamptz,
    ADD COLUMN preview_request uuid,
    ADD COLUMN ready_attempt integer NOT NULL DEFAULT 1;

-- 동의 철회로 참여자의 연결이 먼저 끊겨도 기존 샘플의 삭제 기한을 지킨다.
CREATE TABLE voice_sample_rooms (
    sample_id text NOT NULL REFERENCES voice_uploads(sample_id) ON DELETE CASCADE,
    room_id text NOT NULL,
    participant_id text NOT NULL,
    PRIMARY KEY (sample_id,room_id,participant_id)
);
INSERT INTO voice_sample_rooms
SELECT DISTINCT v.sample_id,p.room_id,p.participant_id FROM voice_uploads v
JOIN participants p ON p.voice_sample_id=v.sample_id
WHERE NOT v.deleted AND ((v.owner_type='GUEST' AND p.guest_id=v.owner_id)
    OR (v.owner_type='MEMBER' AND p.user_id=v.owner_id));

-- 방 상태 전송에 실패하면 다음 주기에 DB의 최신 값으로 재시도한다.
CREATE TABLE voice_room_updates (
    participant_id text NOT NULL REFERENCES participants(participant_id) ON DELETE CASCADE,
    deleted_sample_id text NOT NULL DEFAULT '',
    retry_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (participant_id, deleted_sample_id)
);

-- PP-14 입장과 PP-13 동의 철회도 같은 트랜잭션에서 반영한다.
CREATE FUNCTION queue_voice_update() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.voice_sample_id IS NULL THEN RETURN NEW; END IF;
    ELSIF OLD.voice_sample_id IS NOT DISTINCT FROM NEW.voice_sample_id
       AND OLD.voice_clone_on = NEW.voice_clone_on THEN RETURN NEW;
    END IF;
    IF NEW.voice_sample_id IS NOT NULL
       AND (TG_OP='INSERT' OR OLD.voice_sample_id IS DISTINCT FROM NEW.voice_sample_id) THEN
        INSERT INTO voice_sample_rooms
        SELECT sample_id,NEW.room_id,NEW.participant_id FROM voice_uploads
        WHERE sample_id=NEW.voice_sample_id AND NOT deleted
          AND ((owner_type='GUEST' AND owner_id=NEW.guest_id)
            OR (owner_type='MEMBER' AND owner_id=NEW.user_id))
        ON CONFLICT DO NOTHING;
    END IF;
    INSERT INTO voice_room_updates (participant_id) VALUES (NEW.participant_id)
    ON CONFLICT (participant_id,deleted_sample_id) DO UPDATE SET retry_at=now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER voice_change AFTER INSERT OR UPDATE OF voice_sample_id,voice_clone_on
ON participants FOR EACH ROW EXECUTE FUNCTION queue_voice_update();
