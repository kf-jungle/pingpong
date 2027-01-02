-- 모든 멤버가 초대할 수 있는지. 이미 만든 서버에도 적용하고 소유자가 서버마다 끈다.
ALTER TABLE servers ADD COLUMN members_can_invite boolean NOT NULL DEFAULT true;

CREATE OR REPLACE VIEW server_management_access AS
SELECT m.*, r.role_ids, r.top_position,
       m.owner OR m.administrator OR coalesce(r.manage_members, false) AS manage_members,
       m.owner OR m.administrator OR coalesce(r.manage_channels, false) AS manage_channels,
       s.members_can_invite OR m.owner OR m.administrator
           OR coalesce(r.create_invites, false) AS create_invites,
       m.owner OR m.administrator OR coalesce(r.manage_glossary, false) AS manage_glossary
FROM server_member_access m
JOIN servers s ON s.server_id = m.server_id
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
