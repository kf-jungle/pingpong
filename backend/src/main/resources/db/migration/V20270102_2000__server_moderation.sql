-- 멤버와 역할은 유지하고 차단이 해제되면 그 시점의 역할만 다시 적용한다.
CREATE TABLE server_moderation (
    server_id text NOT NULL REFERENCES servers (server_id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
    banned_at timestamptz,
    timeout_until timestamptz,
    PRIMARY KEY (server_id, user_id),
    CHECK (num_nonnulls(banned_at, timeout_until) = 1)
);

-- 기존 열 순서와 이름을 유지해 이 뷰를 참조하는 기존 조회도 차단된 회원을 제외한다.
CREATE OR REPLACE VIEW server_member_access AS
SELECT m.server_id, m.user_id, s.name AS server_name,
       s.owner_user_id = m.user_id AS owner,
       EXISTS (
           SELECT 1 FROM server_member_roles r
           WHERE r.server_id = m.server_id AND r.user_id = m.user_id AND r.role_id = 'admin'
       ) AS administrator,
       x.timeout_until
FROM server_members m JOIN servers s USING (server_id)
LEFT JOIN server_moderation x USING (server_id, user_id)
WHERE x.banned_at IS NULL;

-- 탈퇴·강퇴 뒤 같은 요청을 다시 받아도 새 멤버십에 집행하지 않는다.
CREATE TABLE server_moderation_actions (
    server_id text NOT NULL REFERENCES servers ON DELETE CASCADE,
    actor_user_id text NOT NULL,
    request_id uuid NOT NULL,
    target_user_id text NOT NULL,
    action text NOT NULL CHECK (action IN ('timeout','clear_timeout','kick','ban','unban','leave')),
    duration_seconds integer,
    reason text CHECK (char_length(reason) <= 500),
    applied_at timestamptz NOT NULL,
    PRIMARY KEY (server_id, actor_user_id, request_id)
);
