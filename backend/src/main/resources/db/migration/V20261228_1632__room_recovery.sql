-- 기존 참여는 그대로 둔다. 최초 세션이 확인되지 않는 과거 행은 쿠키만으로 복구하지 않는다.
ALTER TABLE participants
    ADD COLUMN owner_session_ref uuid,
    ADD COLUMN livekit_sid text,
    ADD COLUMN session_version bigint NOT NULL DEFAULT 0 CHECK (session_version >= 0),
    ADD COLUMN reconnect_deadline_at timestamptz,
    ADD COLUMN resume_until timestamptz;

CREATE INDEX participants_reconnect_deadline ON participants (reconnect_deadline_at, participant_id)
    WHERE left_at IS NULL AND reconnect_deadline_at IS NOT NULL;
CREATE INDEX participants_current_user ON participants (user_id)
    WHERE left_at IS NULL AND user_id IS NOT NULL;
CREATE INDEX participants_current_guest ON participants (guest_id)
    WHERE left_at IS NULL AND guest_id IS NOT NULL;
