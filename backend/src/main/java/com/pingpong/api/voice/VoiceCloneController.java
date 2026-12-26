package com.pingpong.api.voice;

import com.pingpong.api.auth.CurrentUser;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
class VoiceCloneController {
    private final VoiceSampleService samples;

    VoiceCloneController(VoiceSampleService samples) {
        this.samples = samples;
    }

    record Preview(@NotNull @AssertTrue Boolean consent) {}

    record Speaker(
            @NotBlank @Size(max = 128) String roomId,
            @NotBlank @Size(max = 128) String participantId,
            @NotBlank @Size(max = 128) String voiceSampleId) {}

    record Synthesis(
            @NotNull @Valid Speaker speaker,
            @NotNull @Pattern(regexp = "ko|en|ja|zh") String targetLang,
            @NotBlank @Size(max = 512) String text) {}

    @PostMapping("/api/v1/voice-samples/{id}/preview")
    ResponseEntity<byte[]> preview(
            @PathVariable String id,
            @Valid @RequestBody Preview input,
            HttpServletRequest request) {
        // 브라우저에서 임의 문장을 지정할 수 없다.
        return audio(samples.preview(CurrentUser.of(request), id));
    }

    @PostMapping("/internal/voice-clones/check")
    ResponseEntity<Void> check(@Valid @RequestBody Speaker speaker) {
        samples.requireReady(speaker);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/internal/voice-clones/synthesize")
    ResponseEntity<byte[]> synthesize(@Valid @RequestBody Synthesis input) {
        return audio(samples.synthesize(input));
    }

    private ResponseEntity<byte[]> audio(byte[] wav) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.parseMediaType("audio/wav"))
                .body(wav);
    }
}
