package com.pingpong.api.voice;

import com.pingpong.api.auth.RoomParticipant;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/rooms/{room_id}/participants/me/voice-sample")
class RoomVoiceController {
    private final VoiceSampleService samples;

    RoomVoiceController(VoiceSampleService samples) {
        this.samples = samples;
    }

    record Selection(
            @Size(max = 128) @Pattern(regexp = "vs_[a-zA-Z0-9_-]+") String voiceSampleId,
            @NotNull Boolean voiceCloneOn,
            Boolean grantVoiceConsent) {}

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
            @AuthenticationPrincipal RoomParticipant me, @Valid @RequestBody Selection selection) {
        return samples.select(me, selection);
    }
}
