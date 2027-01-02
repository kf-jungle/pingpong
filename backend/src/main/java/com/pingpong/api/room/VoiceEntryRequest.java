package com.pingpong.api.room;

import com.pingpong.api.common.Lang;
import com.pingpong.api.consent.Consents;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

record VoiceEntryRequest(
        @NotNull Lang speakLang,
        @NotNull Lang listenLang,
        @NotNull @Valid Consents consents,
        @Nullable String voiceSampleId,
        @Nullable @Schema(description = "쓰지 않는다. 이 서버에서 보이는 이름으로 입장한다", deprecated = true)
                String nickname,
        @Pattern(regexp = EntryRequest.UUID_V4) @Nullable String requestId,
        @Nullable String expectedRoomId,
        @Nullable Boolean fromRecruitment) {}
