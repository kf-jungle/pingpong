-- PP-113의 예약과 일반 전송은 동일한 첨부 목록을 사용한다.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]';
ALTER TABLE messages ADD COLUMN link_preview jsonb;

-- 원문과 별도로 외부 서비스에서 읽어 온 카드만 만료시킨다.
CREATE INDEX messages_preview_age ON messages ((COALESCE(edited_at, created_at)))
    WHERE link_preview IS NOT NULL;
