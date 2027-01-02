package com.pingpong.api.report;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerAccess;
import com.pingpong.api.report.CreateReportRequest.ContextType;
import com.pingpong.api.report.CreateReportRequest.TargetType;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
class ReportRepository {
    private final JdbcClient db;

    private final ServerAccess access;

    ReportRepository(JdbcClient db, ServerAccess access) {
        this.access = access;
        this.db = db;
    }

    // 같은 회원의 모든 대상이 시간당 한도를 공유한다. 대기 뒤의 조회는 새 스냅샷에서 별도 SQL로 실행한다.
    @Transactional(propagation = Propagation.MANDATORY)
    void lockReporter(String reporterId) {
        db.sql("SELECT pg_advisory_xact_lock(hashtextextended('report:' || ?, 0))")
                .param(reporterId)
                .query((rs, i) -> true)
                .single();
    }

    Instant now() {
        return db.sql("SELECT clock_timestamp()")
                .query((rs, i) -> rs.getTimestamp(1).toInstant())
                .single();
    }

    boolean memberExists(String userId) {
        return db.sql("SELECT 1 FROM users WHERE user_id = ? FOR KEY SHARE")
                .param(userId)
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    boolean serverMember(String serverId, String userId) {
        access.holdPermissions(serverId);
        return db.sql("SELECT 1 FROM server_member_access WHERE server_id = ? AND user_id = ?")
                .params(serverId, userId)
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    record Context(
            ContextType type,
            @Nullable String serverId,
            @Nullable String channelId,
            @Nullable String roomId) {}

    record VoiceTarget(String userId, Context context) {}

    // 양쪽 모두 회원으로 같은 시각에 참여한 기록이 있어야 한다. 재입장 전후의 기록이 여럿이어도 한 번만 읽는다.
    // 과거 동석 여부만 조회한다. 방과 참여자를 잠그면 통화 입장 시의 잠금 순서와 충돌한다.
    Optional<VoiceTarget> sharedRoom(String reporter, CreateReportRequest request) {
        return db.sql(
                        """
                        SELECT r.voice_channel_id, c.server_id, b.user_id
                        FROM rooms r
                        JOIN participants a ON a.room_id = r.room_id
                        JOIN participants b ON b.room_id = r.room_id
                        LEFT JOIN channels c ON c.channel_id = r.voice_channel_id
                        WHERE r.room_id = ? AND a.user_id = ? AND b.user_id IS NOT NULL
                          AND (b.user_id = ? OR b.participant_id = ?)
                          AND greatest(a.joined_at, b.joined_at) <
                              least(coalesce(a.left_at, 'infinity'), coalesce(b.left_at, 'infinity'))
                        LIMIT 1
                        """)
                .params(
                        request.contextRoomId(),
                        reporter,
                        request.targetId(),
                        request.targetParticipantId())
                .query((rs, i) -> {
                    var channel = rs.getString("voice_channel_id");
                    return new VoiceTarget(
                            rs.getString("user_id"),
                            new Context(
                                    channel == null
                                            ? ContextType.PARTY_VOICE
                                            : ContextType.SERVER_VOICE,
                                    rs.getString("server_id"),
                                    channel,
                                    request.contextRoomId()));
                })
                .optional();
    }

    Optional<Context> chatChannel(String channel) {
        return db.sql(
                        """
                        SELECT server_id FROM channels
                        WHERE channel_id = ? AND type IN ('text','announcement','direct','group')
                        FOR SHARE
                        """)
                .param(channel)
                .query((rs, i) -> {
                    var server = rs.getString("server_id");
                    return new Context(
                            server == null ? ContextType.DM : ContextType.SERVER_CHAT,
                            server,
                            channel,
                            null);
                })
                .optional();
    }

    // 채널 신고는 서버 잠금 후 활성 회원인지 다시 확인한다. DM은 기존 참여자 행을 잠근다.
    boolean lockMembership(String channel, String user) {
        db.sql("SELECT server_id FROM channels WHERE channel_id=? AND server_id IS NOT NULL")
                .param(channel)
                .query(String.class)
                .optional()
                .ifPresent(access::holdPermissions);
        return db.sql(
                        """
                        SELECT EXISTS (
                            SELECT 1 FROM channels c JOIN server_member_access m USING (server_id)
                            WHERE c.channel_id = :channel AND m.user_id = :user
                            FOR SHARE OF c
                        ) OR EXISTS (
                            SELECT 1 FROM channels c JOIN dm_members d USING (channel_id)
                            WHERE c.channel_id = :channel AND c.server_id IS NULL AND d.user_id = :user
                            FOR SHARE OF c,d
                        )
                        """)
                .param("channel", channel)
                .param("user", user)
                .query(Boolean.class)
                .single();
    }

    // 권한을 검사하기 전에는 채널 번호만 찾는다.
    Optional<String> messageChannel(String message) {
        return db.sql("SELECT channel_id FROM messages WHERE message_id = ? AND deleted_at IS NULL")
                .param(message)
                .query(String.class)
                .optional();
    }

    // 소속과 읽기 권한을 확인한 뒤 본문이 여전히 같은 채널에 있는지 확인한다.
    // 다른 신고자는 동시에 읽되, 수정·삭제는 원문 복사가 끝날 때까지 기다린다.
    boolean lockMessage(String message, String channel) {
        return db.sql(
                        """
                        SELECT 1 FROM messages
                        WHERE message_id = ? AND channel_id = ? AND deleted_at IS NULL AND body IS NOT NULL
                        FOR SHARE
                        """)
                .params(message, channel)
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    boolean isDuplicate(String reporterId, CreateReportRequest request, Instant now) {
        if (request.targetType() == TargetType.MESSAGE) {
            return db.sql(
                            """
                            SELECT 1 FROM reports
                            WHERE reporter_id = ? AND target_message_id = ? AND expires_at > ?
                            """)
                    .params(reporterId, request.targetId(), Timestamp.from(now))
                    .query(Integer.class)
                    .optional()
                    .isPresent();
        }
        return db.sql(
                        """
                        SELECT 1 FROM reports
                        WHERE reporter_id = ? AND target_type = ? AND coalesce(target_user_id,target_server_id) = ?
                          AND reason_code = ? AND created_at > ? LIMIT 1
                        """)
                .params(
                        reporterId,
                        request.targetType().name(),
                        request.targetId(),
                        request.reasonCode().name(),
                        Timestamp.from(now.minus(Duration.ofMinutes(10))))
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    int recentCount(String reporterId, Instant now) {
        return db.sql("SELECT count(*) FROM reports WHERE reporter_id = ? AND created_at > ?")
                .params(reporterId, Timestamp.from(now.minus(Duration.ofHours(1))))
                .query(Integer.class)
                .single();
    }

    CreateReportResponse insert(
            String reporterId, CreateReportRequest request, Context context, Instant now) {
        String message = request.targetType() == TargetType.MESSAGE ? request.targetId() : null;
        if (message != null) {
            // 새벽 일괄 삭제를 기다리는 만료 행이 부분 유일 인덱스에서 재신고를 막지 않도록 한다.
            db.sql(
                            """
                            DELETE FROM reports
                            WHERE reporter_id = ? AND target_message_id = ? AND expires_at <= ?
                            """)
                    .params(reporterId, message, Timestamp.from(now))
                    .update();
        }
        // 원문과 작성자는 잠가 둔 한 행에서 DB 안에서만 복사한다.
        return db.sql(
                        """
                        WITH evidence AS (
                            SELECT author_id, body FROM messages
                            WHERE message_id = :message AND channel_id = :channel
                        )
                        INSERT INTO reports (reporter_id, target_type, target_user_id, target_server_id,
                            reason_code, description, context_type, context_server_id, context_channel_id,
                            context_room_id, created_at, expires_at, target_message_id, message_author_id, message_snapshot)
                        VALUES (:reporter, :target, :user, :server, :reason, :description, :context,
                            :serverContext, :channel, :room, :created, :expires, :message,
                            (SELECT author_id FROM evidence), (SELECT body FROM evidence))
                        ON CONFLICT (reporter_id, target_message_id) WHERE target_message_id IS NOT NULL
                        DO NOTHING
                        RETURNING report_id, created_at
                        """)
                .param("reporter", reporterId)
                .param("target", request.targetType().name())
                .param("message", message)
                .param("user", request.targetType() == TargetType.USER ? request.targetId() : null)
                .param(
                        "server",
                        request.targetType() == TargetType.SERVER ? request.targetId() : null)
                .param("reason", request.reasonCode().name())
                .param("description", request.description())
                .param("context", context.type().name())
                .param("serverContext", context.serverId())
                .param("channel", context.channelId())
                .param("room", context.roomId())
                .param("created", Timestamp.from(now))
                .param("expires", Timestamp.from(now.plus(Duration.ofDays(90))))
                .query((rs, i) ->
                        new CreateReportResponse(
                                rs.getString("report_id"),
                                rs.getTimestamp("created_at").toInstant()))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.REPORT_DUPLICATE));
    }

    int deleteExpired(Instant now) {
        return db.sql("DELETE FROM reports WHERE expires_at <= ?")
                .param(Timestamp.from(now))
                .update();
    }
}
