-- 소유자는 servers.owner_user_id, 기본 멤버는 server_members가 기준이다.
-- 탈퇴 후 같은 서버에 다시 가입해도 예전 역할은 가져오지 않는다.
CREATE TABLE server_member_roles (
    server_id text NOT NULL,
    user_id text NOT NULL,
    role_id text NOT NULL CHECK (role_id = 'admin'),
    PRIMARY KEY (server_id, user_id, role_id),
    FOREIGN KEY (server_id, user_id) REFERENCES server_members (server_id, user_id)
        ON DELETE CASCADE
);

-- 채널과 서버 관리에서 같은 소속과 소유자를 본다. 세션에 역할을 복사하지 않는다.
CREATE VIEW server_member_access AS
SELECT m.server_id, m.user_id, s.name AS server_name,
       s.owner_user_id = m.user_id AS owner,
       EXISTS (
           SELECT 1 FROM server_member_roles r
           WHERE r.server_id = m.server_id AND r.user_id = m.user_id AND r.role_id = 'admin'
       ) AS administrator
FROM server_members m JOIN servers s USING (server_id);
