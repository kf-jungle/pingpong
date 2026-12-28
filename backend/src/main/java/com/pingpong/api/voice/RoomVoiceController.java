package com.pingpong.api.voice;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.annotation.JsonDeserialize;

@RestController
@RequestMapping("/api/v1/rooms/{room_id}/participants/me/voice-sample")
class RoomVoiceController {
    private final VoiceSampleService samples;

    RoomVoiceController(VoiceSampleService samples) {
        this.samples = samples;
    }

    record Selection(
            @Size(max = 128) @Pattern(regexp = "vs_[a-zA-Z0-9_-]+") String voiceSampleId,
            @NotNull @JsonDeserialize(using = VoiceInput.Flag.class) Boolean voiceCloneOn,
            @JsonDeserialize(using = VoiceInput.Flag.class) Boolean grantVoiceConsent) {}

    record Status(
            String voiceSampleId,
            boolean voiceCloneOn,
            String state,
            boolean voiceSampleConsent,
            boolean aiProcessingConsent,
            boolean transcriptConsent) {}

    @GetMapping
    Status status(@AuthenticationPrincipal RoomParticipant me) {
        return samples.status(me);
    }

    @PutMapping
    Status select(
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody Selection selection,
            HttpServletRequest request) {
        return samples.select(me, selection, RoomTokenService.bearer(request));
    }
}
