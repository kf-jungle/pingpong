package com.pingpong.api.consent;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

// PP-14 연동 전 시연용. 이 경로에서는 실제 방 참여 권한이나 토큰을 발급하지 않는다.
@Profile("local-consent")
@RestController
@RequestMapping("/api/v1/local/guest-consents")
class GuestConsentController {
    static final String VERSION = "local-guest-v2";
    private final ConsentHistory history;

    GuestConsentController(ConsentHistory history) {
        this.history = history;
    }

    enum Mode {
        SPEAK,
        LISTEN,
        SERVER
    }

    record Entry(
            @NotNull UUID eventId,
            @NotNull String noticeVersion,
            @Positive Integer roomId,
            @NotNull Mode mode,
            @NotNull Boolean termsAccepted,
            @NotNull Boolean aiProcessing,
            @NotNull Boolean voiceUse,
            @NotNull Boolean termsChecked,
            @NotNull Boolean aiChecked,
            @NotNull Boolean voiceChecked) {
        String roomKey() {
            return roomId == null ? null : roomId.toString();
        }
    }

    record Transcript(@NotNull String noticeVersion, @NotNull Boolean transcript) {}

    record Receipt(UUID entryId, String noticeVersion, boolean transcript) {}

    @PostMapping
    Receipt record(@Valid @RequestBody Entry entry, HttpServletRequest request) {
        if (!VERSION.equals(entry.noticeVersion())
                || (entry.mode() == Mode.SERVER) != (entry.roomId() == null)
                || (entry.mode() != Mode.SPEAK && (entry.aiChecked() || entry.voiceChecked()))) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        if (!entry.termsAccepted()) {
            throw new ApiException(ErrorCode.CONSENT_REQUIRED);
        }
        new Consents(entry.aiProcessing(), entry.voiceUse(), false, false)
                .validateFor(entry.mode() != Mode.SPEAK);
        history.recordEntry(guest(request), entry);
        return new Receipt(entry.eventId(), VERSION, false);
    }

    @PutMapping("/{entryId}/transcript")
    Receipt change(
            @PathVariable UUID entryId,
            @Valid @RequestBody Transcript value,
            HttpServletRequest request) {
        if (!VERSION.equals(value.noticeVersion()))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        history.recordTranscript(guest(request), entryId, value.transcript());
        return new Receipt(entryId, VERSION, value.transcript());
    }

    private static String guest(HttpServletRequest request) {
        String guestId = CurrentUser.of(request).guestId();
        if (guestId == null) throw new ApiException(ErrorCode.FORBIDDEN);
        return guestId;
    }
}
