-- 기존 역할의 멤버·채널 관리나 초대 권한으로 운영 권한을 자동 위임하지 않는다.
CREATE TABLE server_role_delegations (
    server_id text NOT NULL,
    role_id text NOT NULL,
    action text NOT NULL CHECK (action IN ('manage_messages', 'moderate_members', 'manage_server')),
    PRIMARY KEY (server_id, role_id, action),
    FOREIGN KEY (server_id, role_id) REFERENCES server_custom_roles (server_id, role_id)
        ON DELETE CASCADE
);
