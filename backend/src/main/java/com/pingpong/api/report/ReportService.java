package com.pingpong.api.report;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerRoleDelegations;
import com.pingpong.api.report.CreateReportRequest.ContextType;
import com.pingpong.api.report.ReportRepository.Context;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class ReportService {
    private static final Logger log = LoggerFactory.getLogger(ReportService.class);
    private final ReportRepository reports;
    private final ChannelAccess access;

    private final ServerRoleDelegations delegations;

    ReportService(
            ReportRepository reports, ChannelAccess access, ServerRoleDelegations delegations) {
        this.delegations = delegations;
        this.reports = reports;
        this.access = access;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ServerReportsResponse list(String actor, String serverId, @Nullable String before) {
        delegations.requireReportReview(actor, serverId);
        if (before != null && (before.isBlank() || before.indexOf('\0') >= 0))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        return reports.list(serverId, before);
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public CreateReportResponse create(String reporterId, CreateReportRequest request) {
        // 웹에서 회원을 조회한 직후 다른 탭이 로그인 계정을 바꿀 수 있다.
        if (!reporterId.equals(request.expectedUserId()))
            throw new ApiException(ErrorCode.FORBIDDEN);
        request.validate(reporterId);
        reports.lockReporter(reporterId);
        if (!reports.memberExists(reporterId)) throw new ApiException(ErrorCode.LOGIN_REQUIRED);
        Context context;
        if (request.voiceReport()) {
            var voice =
                    reports.sharedRoom(reporterId, request).orElseThrow(ReportService::notFound);
            context = voice.context();
            if (context.type() != request.contextType()
                    || (context.channelId() != null && !canRead(reporterId, context.channelId())))
                throw notFound();
            if (reporterId.equals(voice.userId()))
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            if (!reports.memberExists(voice.userId())) throw notFound();
            // 재입장하거나 다른 경로로 신고해도 중복 판정과 저장에는 같은 회원 번호를 쓴다.
            request = request.forMember(voice.userId());
        } else {
            context =
                    switch (request.targetType()) {
                        case USER -> userContext(reporterId, request);
                        case SERVER -> {
                            if (!reports.serverMember(request.targetId(), reporterId))
                                throw notFound();
                            yield new Context(ContextType.SERVER, null, null, null);
                        }
                        case MESSAGE -> {
                            var channel =
                                    reports.messageChannel(request.targetId())
                                            .orElseThrow(ReportService::notFound);
                            var chat =
                                    reports.chatChannel(channel)
                                            .orElseThrow(ReportService::notFound);
                            if (!canRead(reporterId, channel)
                                    || !reports.lockMessage(request.targetId(), channel))
                                throw notFound();
                            yield chat;
                        }
                    };
        }
        var now = reports.now();
        if (reports.isDuplicate(reporterId, request, now))
            throw new ApiException(ErrorCode.REPORT_DUPLICATE);
        if (reports.recentCount(reporterId, now) >= 10)
            throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
        try {
            return reports.insert(reporterId, request, context, now);
        } catch (DataAccessException error) {
            // 제약 위반의 PostgreSQL DETAIL에는 신고 내용이 포함될 수 있다.
            log.error("신고 저장 실패 type={}", error.getClass().getSimpleName());
            throw new ApiException(ErrorCode.INTERNAL_ERROR);
        }
    }

    private Context userContext(String reporter, CreateReportRequest request) {
        var target = request.targetId();
        if (!reports.memberExists(target)) throw notFound();
        var type = request.contextType();
        if (type == null || type == ContextType.PROFILE)
            return new Context(ContextType.PROFILE, null, null, null);
        var channel = request.contextChannelId();
        var ctx = reports.chatChannel(channel).orElseThrow(ReportService::notFound);
        if (ctx.type() != type || !canRead(reporter, channel) || !canRead(target, channel))
            throw notFound();
        return ctx;
    }

    private boolean canRead(String user, String channel) {
        return reports.lockMembership(channel, user)
                && access.can(user, channel, ChannelPermission.READ);
    }

    private static ApiException notFound() {
        return new ApiException(ErrorCode.NOT_FOUND);
    }
}
