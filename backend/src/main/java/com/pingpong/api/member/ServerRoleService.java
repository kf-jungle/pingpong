package com.pingpong.api.member;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.ChannelCalls;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ServerRoleService {
    private static final String COLUMNS =
            "role_id, name, color, position, manage_members, manage_channels, create_invites,"
                    + " manage_glossary";
    private final JdbcClient jdbc;
    private final ServerAccess access;
    private final ChannelCalls calls;

    ServerRoleService(JdbcClient jdbc, ServerAccess access, ChannelCalls calls) {
        this.jdbc = jdbc;
        this.access = access;
        this.calls = calls;
    }

    @Transactional
    ServerRolesResponse list(String actor, String serverId) {
        if (jdbc.sql(
                        "SELECT user_id FROM server_members WHERE server_id = :server AND user_id = :actor FOR SHARE")
                .param("server", serverId)
                .param("actor", actor)
                .query(String.class)
                .optional()
                .isEmpty()) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        var roles =
                jdbc.sql(
                                "SELECT "
                                        + COLUMNS
                                        + " FROM server_custom_roles WHERE server_id = :server ORDER BY position")
                        .param("server", serverId)
                        .query(ServerRoleResponse.class)
                        .list();
        return new ServerRolesResponse(serverId, roles);
    }

    @Transactional
    ServerRoleResponse create(String actor, String serverId, CreateServerRoleRequest input) {
        access.lockOwner(actor, serverId);
        return jdbc.sql(
                        """
                        INSERT INTO server_custom_roles (server_id, name, color, position,
                                                         manage_members, manage_channels, create_invites,
                                                         manage_glossary)
                        SELECT :server, :name, :color, COUNT(*) + 1, :members, :channels, :invites,
                               :glossary
                        FROM server_custom_roles WHERE server_id = :server
                        RETURNING %s
                        """
                                .formatted(COLUMNS))
                .param("server", serverId)
                .param("name", input.name())
                .param("color", input.color())
                .param("members", input.manageMembers())
                .param("channels", input.manageChannels())
                .param("invites", input.createInvites())
                .param("glossary", input.manageGlossary())
                .query(ServerRoleResponse.class)
                .single();
    }

    @Transactional
    ServerRoleResponse update(
            String actor, String serverId, String roleId, UpdateServerRoleRequest input) {
        access.lockOwner(actor, serverId);
        if (input.position() != null) {
            move(serverId, roleId, input.position());
        }
        return jdbc.sql(
                        """
                        UPDATE server_custom_roles
                        SET name = COALESCE(:name, name), color = COALESCE(:color, color),
                            manage_members = COALESCE(:members, manage_members),
                            manage_channels = COALESCE(:channels, manage_channels),
                            create_invites = COALESCE(:invites, create_invites),
                            manage_glossary = COALESCE(:glossary, manage_glossary)
                        WHERE server_id = :server AND role_id = :role
                        RETURNING %s
                        """
                                .formatted(COLUMNS))
                .param("server", serverId)
                .param("role", roleId)
                .param("name", input.name())
                .param("color", input.color())
                .param("members", input.manageMembers())
                .param("channels", input.manageChannels())
                .param("invites", input.createInvites())
                .param("glossary", input.manageGlossary())
                .query(ServerRoleResponse.class)
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private void move(String serverId, String roleId, int position) {
        int previous =
                jdbc.sql(
                                "SELECT position FROM server_custom_roles WHERE server_id = :server AND role_id = :role")
                        .param("server", serverId)
                        .param("role", roleId)
                        .query(Integer.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (position == previous) {
            return;
        }
        // 이동 구간만 한 문장으로 밀어 1부터 빈칸 없이 유지한다. 범위를 벗어난 요청은 건드리지 않는다.
        int changed =
                jdbc.sql(
                                """
                                UPDATE server_custom_roles
                                SET position = CASE WHEN role_id = :role THEN :position ELSE position + :step END
                                WHERE server_id = :server AND position BETWEEN :first AND :last
                                  AND EXISTS (
                                      SELECT 1 FROM server_custom_roles
                                      WHERE server_id = :server AND position = :position
                                  )
                                """)
                        .param("server", serverId)
                        .param("role", roleId)
                        .param("position", position)
                        .param("step", previous < position ? -1 : 1)
                        .param("first", Math.min(position, previous))
                        .param("last", Math.max(position, previous))
                        .update();
        if (changed == 0) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
    }

    @Transactional
    void delete(String actor, String serverId, String roleId) {
        access.lockOwner(actor, serverId);
        int previous =
                jdbc.sql(
                                "DELETE FROM server_custom_roles WHERE server_id = :server AND role_id = :role RETURNING position")
                        .param("server", serverId)
                        .param("role", roleId)
                        .query(Integer.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        jdbc.sql(
                        "UPDATE server_custom_roles SET position = position - 1 WHERE server_id = :server AND position > :previous")
                .param("server", serverId)
                .param("previous", previous)
                .update();
        calls.leaveHidden(serverId);
    }
}
