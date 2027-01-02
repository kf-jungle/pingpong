package com.pingpong.api.room;

import com.pingpong.api.common.Lang;
import com.pingpong.api.consent.Consents;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

record VoiceEntryRequest(
        @NotNull Lang speakLang,
        @NotNull Lang listenLang,
        @NotNull @Valid Consents consents,
        @Nullable String voiceSampleId,
        @Nullable String nickname,
        @Pattern(regexp = EntryRequest.UUID_V4) @Nullable String requestId,
        @Nullable String expectedRoomId,
        @Nullable Boolean fromRecruitment) {}
