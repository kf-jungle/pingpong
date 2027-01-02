-- 마지막 역할이나 멤버가 사라져도 설정이 없는 채널로 돌아가지 않도록 별도로 보관한다.
CREATE TABLE channel_permission_settings (
    channel_id text PRIMARY KEY REFERENCES channels (channel_id) ON DELETE CASCADE,
    server_id text NOT NULL REFERENCES servers (server_id),
    is_private boolean NOT NULL DEFAULT false,
    UNIQUE (server_id, channel_id)
);

CREATE TABLE channel_permission_grants (
    server_id text NOT NULL,
    channel_id text NOT NULL,
    action text NOT NULL CHECK (action IN ('read', 'write', 'connect', 'speak')),
    allowed boolean NOT NULL,
    administrator boolean NOT NULL,
    -- 역할·회원 ID가 없으면 administrator로 관리자와 멤버 전체를 구분한다.
    role_id text,
    user_id text,
    CHECK (num_nonnulls(role_id, user_id) + administrator::integer <= 1),
    UNIQUE NULLS NOT DISTINCT (channel_id, action, administrator, role_id, user_id),
    FOREIGN KEY (server_id, channel_id) REFERENCES channel_permission_settings (server_id, channel_id)
        ON DELETE CASCADE,
    FOREIGN KEY (server_id, role_id) REFERENCES server_custom_roles (server_id, role_id)
        ON DELETE CASCADE,
    FOREIGN KEY (server_id, user_id) REFERENCES server_members (server_id, user_id)
        ON DELETE CASCADE
);
CREATE INDEX channel_permission_grants_by_role ON channel_permission_grants (server_id, role_id)
    WHERE role_id IS NOT NULL;
CREATE INDEX channel_permission_grants_by_user ON channel_permission_grants (server_id, user_id)
    WHERE user_id IS NOT NULL;
