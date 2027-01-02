package com.pingpong.api.notification;

import java.util.List;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@io.swagger.v3.oas.annotations.tags.Tag(name = "알림 설정")
@io.swagger.v3.oas.annotations.security.SecurityRequirement(name = "session")
@RestController
@RequestMapping("/api/v1/me/notification-settings")
class NotificationSettingController {
    private final NotificationSettings settings;

    NotificationSettingController(NotificationSettings settings) {
        this.settings = settings;
    }

    @GetMapping
    NotificationResponse get(Authentication auth) {
        return settings.read(auth.getName());
    }

    @PatchMapping
    NotificationResponse update(Authentication auth, @RequestBody NotificationChange change) {
        return settings.update(auth.getName(), change);
    }
}

record NotificationChange(
        String mode,
        Boolean mentions,
        Boolean allowMentionsWhenMuted,
        String serverId,
        String channelId,
        Integer mentionMask,
        Boolean allowEveryone) {}

record NotificationTarget(
        String serverId,
        String serverName,
        String channelId,
        String channelName,
        String mode,
        String latestSeq,
        Boolean canWrite,
        @com.fasterxml.jackson.annotation.JsonInclude(
                        com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                Integer mentionMask,
        @com.fasterxml.jackson.annotation.JsonInclude(
                        com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                Boolean allowEveryone) {}

/** 놓친 1:1 DM을 찾는 기준. 차단한 사이면 {@code canWrite}가 false다. */
record NotificationDm(String channelId, String latestSeq, boolean canWrite) {}

record NotificationResponse(
        String userId,
        String mode,
        boolean mentions,
        boolean allowMentionsWhenMuted,
        List<NotificationTarget> targets,
        List<String> mutedDms,
        List<NotificationDm> dms) {}
