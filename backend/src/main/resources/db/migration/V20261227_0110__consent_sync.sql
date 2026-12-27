-- 동의 변경과 함께 기록해 커밋 후 서버가 재시작해도 최신 상태를 다시 보낸다.
ALTER TABLE participants ADD COLUMN consent_sync_at timestamptz;
CREATE INDEX participants_pending_consent ON participants (consent_sync_at)
    WHERE consent_sync_at IS NOT NULL AND left_at IS NULL;
