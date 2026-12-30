-- 일반 퇴장은 재입장을 허용하고, 내보낸 회원의 이력은 임시방을 삭제할 때까지 유지한다.
ALTER TABLE participants ADD COLUMN removed boolean NOT NULL DEFAULT false
    CHECK (NOT removed OR left_at IS NOT NULL);

CREATE INDEX participants_removed_user ON participants (room_id, user_id)
    WHERE removed AND user_id IS NOT NULL;
