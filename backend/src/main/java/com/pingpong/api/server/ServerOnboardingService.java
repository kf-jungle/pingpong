package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 서버에 들어오는 사람에게 보여 줄 안내. 소유자와 관리자가 고치고 모든 멤버가 읽는다. */
@Service
class ServerOnboardingService {
    private final JdbcClient jdbc;
    private final ChannelAccess channels;

    ServerOnboardingService(JdbcClient jdbc, ChannelAccess channels) {
        this.jdbc = jdbc;
        this.channels = channels;
    }

    ServerOnboardingResponse get(String userId, String serverId) {
        return jdbc.sql(
                        """
                        SELECT s.rules, s.rules_version,
                               s.rules IS NOT NULL AND m.seen_rules_version < s.rules_version
                                   AS rules_unread,
                               e.can_edit,
                               CASE WHEN e.can_edit THEN s.welcome_channel_id END
                                   AS welcome_channel_id,
                               CASE WHEN e.can_edit THEN s.welcome_text END AS welcome_text
                        FROM servers s
                        JOIN server_members m USING (server_id)
                        JOIN server_member_access a USING (server_id, user_id)
                        CROSS JOIN LATERAL (SELECT a.owner OR a.administrator AS can_edit) e
                        WHERE server_id = :server AND user_id = :user
                        """)
                .param("server", serverId)
                .param("user", userId)
                .query(ServerOnboardingResponse.class)
                .optional()
                // 없는 서버도 같은 오류를 주어 있는지 알리지 않는다.
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    /** 규칙이 그대로면 번호를 올리지 않는다. 고친 사람은 이미 읽은 것으로 본다. */
    @Transactional
    ServerOnboardingResponse update(
            String userId, String serverId, UpdateOnboardingRequest request) {
        // 관리자에서 내려오는 중이면 끝난 뒤의 권한으로 확인한다. 읽기 잠금으로 시작하면 함께 고치는 두 사람이 서로를 기다린다.
        jdbc.sql("SELECT 1 FROM servers WHERE server_id = :server FOR NO KEY UPDATE")
                .param("server", serverId)
                .query(Integer.class)
                .optional();
        if (!get(userId, serverId).canEdit()) throw new ApiException(ErrorCode.FORBIDDEN);
        var channelId = request.welcomeChannelId();
        // 관리자도 비공개 채널은 못 볼 수 있다. 있는지 알리지 않게 없는 채널과 똑같이 답한다.
        if (channelId != null
                && !(isTextChannel(serverId, channelId)
                        && channels.can(userId, channelId, ChannelPermission.READ))) {
            throw new ApiException(ErrorCode.NOT_FOUND);
        }
        boolean changesRules = request.changes(UpdateOnboardingRequest.RULES);
        jdbc.sql(
                        """
                        UPDATE servers SET
                            rules = CASE WHEN :changesRules THEN CAST(:rules AS text) ELSE rules END,
                            rules_version = rules_version
                                + CASE WHEN CAST(:rules AS text) IS DISTINCT FROM rules
                                       AND CAST(:rules AS text) IS NOT NULL THEN 1 ELSE 0 END,
                            welcome_channel_id = CASE WHEN :changesChannel
                                THEN CAST(:channel AS text) ELSE welcome_channel_id END,
                            welcome_text = CASE WHEN :changesText
                                THEN CAST(:text AS text) ELSE welcome_text END
                        WHERE server_id = :server
                        """)
                .param("changesRules", changesRules)
                .param("rules", request.rules())
                .param("changesChannel", request.changes(UpdateOnboardingRequest.WELCOME_CHANNEL))
                .param("channel", channelId)
                .param("changesText", request.changes(UpdateOnboardingRequest.WELCOME_TEXT))
                .param("text", request.welcomeText())
                .param("server", serverId)
                .update();
        var saved = get(userId, serverId);
        if (!changesRules) return saved;
        markSeen(userId, serverId, saved.rulesVersion());
        return get(userId, serverId);
    }

    private boolean isTextChannel(String serverId, String channelId) {
        return jdbc.sql(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM channels
                            WHERE server_id = :server AND channel_id = :channel AND type = 'text'
                        )
                        """)
                .param("server", serverId)
                .param("channel", channelId)
                .query(Boolean.class)
                .single();
    }

    /** 읽는 사이에 규칙이 또 바뀌었으면 새 규칙은 읽지 않은 것으로 남긴다. */
    void markSeen(String userId, String serverId, int version) {
        int updated =
                jdbc.sql(
                                """
                                UPDATE server_members m
                                SET seen_rules_version = greatest(
                                    m.seen_rules_version, least(:version, s.rules_version))
                                FROM servers s JOIN server_member_access a USING (server_id)
                                WHERE s.server_id = m.server_id AND a.user_id = m.user_id
                                  AND m.server_id = :server AND m.user_id = :user
                                """)
                        .param("version", version)
                        .param("server", serverId)
                        .param("user", userId)
                        .update();
        if (updated == 0) throw new ApiException(ErrorCode.FORBIDDEN);
    }
}
