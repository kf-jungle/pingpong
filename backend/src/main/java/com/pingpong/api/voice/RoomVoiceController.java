package com.pingpong.api.voice;

import com.fasterxml.jackson.annotation.JsonInclude;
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
    private final RoomEnrollment enrollment;

    RoomVoiceController(VoiceSampleService samples, RoomEnrollment enrollment) {
        this.samples = samples;
        this.enrollment = enrollment;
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
            boolean transcriptConsent,
            @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean automatic,
            @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean autoVoicePending) {}

    record Grant(
            @NotNull @AssertTrue @JsonDeserialize(using = VoiceInput.Flag.class)
                    Boolean grantVoiceConsent,
            @Size(min = 1, max = 128) String saveToAccountId) {}

    @PostMapping("/automatic")
    @ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    CreateVoiceSampleResponse begin(
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody Grant grant,
            @RequestParam(name = "from_entry", defaultValue = "false") boolean fromEntry,
            HttpServletRequest request) {
        return enrollment.begin(
                me, RoomTokenService.bearer(request), grant.saveToAccountId(), fromEntry);
    }

    @PostMapping("/automatic/{id}/complete")
    Status complete(
            @AuthenticationPrincipal RoomParticipant me,
            @PathVariable String id,
            HttpServletRequest request) {
        return enrollment.complete(me, id, RoomTokenService.bearer(request));
    }

    @DeleteMapping("/automatic/{id}")
    Status cancel(
            @AuthenticationPrincipal RoomParticipant me,
            @PathVariable String id,
            HttpServletRequest request) {
        return enrollment.cancel(me, id, RoomTokenService.bearer(request));
    }

    @GetMapping
    Status status(@AuthenticationPrincipal RoomParticipant me) {
        return samples.status(me);
    }

    @PutMapping
    Status select(
            @AuthenticationPrincipal RoomParticipant me,
            @Valid @RequestBody Selection selection,
            @RequestParam(name = "from_entry", defaultValue = "false") boolean fromEntry,
            HttpServletRequest request) {
        return samples.select(me, selection, RoomTokenService.bearer(request), fromEntry);
    }
}
