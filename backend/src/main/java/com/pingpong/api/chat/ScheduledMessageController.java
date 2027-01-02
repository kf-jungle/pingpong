package com.pingpong.api.chat;

import com.pingpong.api.common.ItemsResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@Tag(name = "예약 메시지")
@SecurityRequirement(name = "session")
@RestController
@RequestMapping("/api/v1")
class ScheduledMessageController {
    private final ScheduledMessages schedules;

    ScheduledMessageController(ScheduledMessages schedules) {
        this.schedules = schedules;
    }

    record Draft(
            String text, Instant sendAt, List<String> fileIds, UUID requestId, Integer revision) {}

    record Reservation(
            UUID scheduledId,
            String channelId,
            String text,
            Instant sendAt,
            List<String> fileIds,
            String state,
            int revision,
            String destination) {}

    @PostMapping("/channels/{channel_id}/scheduled-messages")
    Reservation create(
            Authentication auth,
            @PathVariable("channel_id") String channel,
            @RequestBody Draft draft) {
        return schedules.create(auth.getName(), channel, draft);
    }

    @GetMapping("/me/scheduled-messages")
    ItemsResponse<Reservation> list(Authentication auth) {
        return new ItemsResponse<>(schedules.list(auth.getName()));
    }

    @PatchMapping("/me/scheduled-messages/{scheduled_id}")
    Reservation edit(
            Authentication auth, @PathVariable("scheduled_id") UUID id, @RequestBody Draft draft) {
        return schedules.edit(auth.getName(), id, draft);
    }

    @DeleteMapping("/me/scheduled-messages/{scheduled_id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(Authentication auth, @PathVariable("scheduled_id") UUID id) {
        schedules.cancel(auth.getName(), id);
    }
}
