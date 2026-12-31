-- 기본 관리자 배정과 분리해 이전 버전도 기존 역할을 그대로 읽는다.
CREATE TABLE server_custom_roles (
    server_id text NOT NULL REFERENCES servers (server_id) ON DELETE CASCADE,
    role_id text NOT NULL DEFAULT 'r_' || replace(gen_random_uuid()::text, '-', ''),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40 AND name ~ '[^[:space:]]'),
    color text NOT NULL CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
    position integer NOT NULL CHECK (position > 0),
    manage_members boolean NOT NULL DEFAULT false,
    manage_channels boolean NOT NULL DEFAULT false,
    PRIMARY KEY (server_id, role_id),
    -- 위치를 맞바꾸는 한 문장의 중간 상태는 허용한다.
    UNIQUE (server_id, position) DEFERRABLE INITIALLY IMMEDIATE
);

-- 같은 서버에 속한 멤버와 역할만 연결하고, 탈퇴하거나 역할을 지우면 배정도 지운다.
CREATE TABLE server_custom_role_assignments (
    server_id text NOT NULL,
    user_id text NOT NULL,
    role_id text NOT NULL,
    PRIMARY KEY (server_id, user_id, role_id),
    FOREIGN KEY (server_id, user_id) REFERENCES server_members (server_id, user_id)
        ON DELETE CASCADE,
    FOREIGN KEY (server_id, role_id) REFERENCES server_custom_roles (server_id, role_id)
        ON DELETE CASCADE
);
CREATE INDEX server_custom_role_assignments_by_role
    ON server_custom_role_assignments (server_id, role_id);

-- 관리 권한은 겸임한 모든 역할에서 모으고, 제재 대상과 비교하는 순위만 최상위 역할로 정한다.
CREATE VIEW server_management_access AS
SELECT m.*, r.role_ids, r.top_position,
       m.owner OR m.administrator OR coalesce(r.manage_members, false) AS manage_members,
       m.owner OR m.administrator OR coalesce(r.manage_channels, false) AS manage_channels
FROM server_member_access m
CROSS JOIN LATERAL (
    SELECT ARRAY_AGG(c.role_id ORDER BY c.position) AS role_ids,
           MIN(c.position) AS top_position,
           BOOL_OR(c.manage_members) AS manage_members,
           BOOL_OR(c.manage_channels) AS manage_channels
    FROM server_custom_role_assignments a
    JOIN server_custom_roles c USING (server_id, role_id)
    WHERE a.server_id = m.server_id AND a.user_id = m.user_id
) r;
