package com.pingpong.api.server;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

@Schema(description = "채널. `participants`, `langs`는 WebSocket `voice.updated` 이벤트와 이름을 맞췄다.")
record ChannelResponse(
        @NotNull @Schema(description = "채널 ID", example = "c_2") String channelId,
        @Nullable
                @Schema(
                        description = "속한 카테고리 ID. 없으면 `null` (제안)",
                        example = "cat_1",
                        requiredMode = RequiredMode.REQUIRED)
                String categoryId,
        @NotNull @Schema(description = "채널 이름 (제안)", example = "음성 1") String name,
        @NotNull @Schema(description = "`text`, `voice`, `announcement` (제안)") ChannelType type,
        @Nullable
                @Schema(
                        description = "음성 채널의 현재 인원수. 다른 채널은 `null` (제안)",
                        example = "2",
                        requiredMode = RequiredMode.REQUIRED)
                Integer participants,
        @Nullable
                @Schema(
                        description = "음성 채널 참여자들의 언어. 다른 채널은 `null` (제안)",
                        requiredMode = RequiredMode.REQUIRED)
                List<Lang> langs,
        @Nullable @JsonInclude(JsonInclude.Include.NON_NULL) VoiceRoom voiceRoom) {
    record VoiceRoom(
            String roomId,
            String game,
            @Nullable Integer capacity,
            @Nullable String recruitmentTitle,
            List<Speaker> voiceParticipants,
            boolean reentryDenied) {}

    record Speaker(int number, String nickname, Lang speakLang) {}
}
