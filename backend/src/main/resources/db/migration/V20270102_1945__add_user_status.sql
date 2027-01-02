-- 회원이 고른 활동 상태다. 접속 여부는 저장하지 않고 개인 소켓 연결로 판단한다.
ALTER TABLE users ADD COLUMN status text NOT NULL DEFAULT 'online'
    CONSTRAINT users_status_check CHECK (status IN ('online', 'away', 'in_game', 'offline'));
