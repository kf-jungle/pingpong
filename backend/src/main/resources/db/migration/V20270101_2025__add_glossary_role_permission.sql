-- 이미 만든 역할에는 용어집 관리 권한을 주지 않는다. 소유자가 역할마다 켠다.
ALTER TABLE server_custom_roles ADD COLUMN manage_glossary boolean NOT NULL DEFAULT false;

CREATE OR REPLACE VIEW server_management_access AS
SELECT m.*, r.role_ids, r.top_position,
       m.owner OR m.administrator OR coalesce(r.manage_members, false) AS manage_members,
       m.owner OR m.administrator OR coalesce(r.manage_channels, false) AS manage_channels,
       m.owner OR m.administrator OR coalesce(r.create_invites, false) AS create_invites,
       m.owner OR m.administrator OR coalesce(r.manage_glossary, false) AS manage_glossary
FROM server_member_access m
CROSS JOIN LATERAL (
    SELECT ARRAY_AGG(c.role_id ORDER BY c.position) AS role_ids,
           MIN(c.position) AS top_position,
           BOOL_OR(c.manage_members) AS manage_members,
           BOOL_OR(c.manage_channels) AS manage_channels,
           BOOL_OR(c.create_invites) AS create_invites,
           BOOL_OR(c.manage_glossary) AS manage_glossary
    FROM server_custom_role_assignments a
    JOIN server_custom_roles c USING (server_id, role_id)
    WHERE a.server_id = m.server_id AND a.user_id = m.user_id
) r;
