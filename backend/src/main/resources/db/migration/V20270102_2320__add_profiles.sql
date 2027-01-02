-- 비운 값은 빈 문자열이 아니라 NULL로 저장한다.
ALTER TABLE users
    ADD COLUMN bio text CHECK (char_length(bio) BETWEEN 1 AND 190),
    ADD COLUMN status_message text CHECK (char_length(status_message) BETWEEN 1 AND 60),
    DROP CONSTRAINT users_status_check,
    ADD CONSTRAINT users_status_check
        CHECK (status IN ('online', 'away', 'in_game', 'dnd', 'offline'));

-- 서버마다 직접 정한 값. NULL이면 기본 프로필이 보인다. 탈퇴하면 함께 지워진다.
-- server_members에 열로 더하지 않는다. 메시지를 저장할 때 그 행을 잠그므로 프로필 수정과 서로 기다리게 된다.
CREATE TABLE server_profiles (
    server_id text NOT NULL,
    user_id text NOT NULL,
    nickname text CHECK (char_length(nickname) BETWEEN 1 AND 20),
    bio text CHECK (char_length(bio) BETWEEN 1 AND 190),
    PRIMARY KEY (server_id, user_id),
    FOREIGN KEY (server_id, user_id) REFERENCES server_members (server_id, user_id)
        ON DELETE CASCADE
);

-- 서버 안에서 보이는 이름과 소개는 모두 여기서 읽는다. users.nickname을 직접 읽으면 화면마다 이름이 달라진다.
CREATE VIEW server_member_profiles AS
SELECT m.server_id, m.user_id,
       coalesce(p.nickname, u.nickname) AS nickname,
       u.nickname AS account_nickname, u.tag,
       coalesce(p.bio, u.bio) AS bio, u.status_message
FROM server_members m
JOIN users u ON u.user_id = m.user_id
LEFT JOIN server_profiles p ON p.server_id = m.server_id AND p.user_id = m.user_id;
