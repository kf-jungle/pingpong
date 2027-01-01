package com.pingpong.api.room;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

record PublicRoomResponse(
        @NotNull @Schema(description = "방 이름", example = "에란겔 스쿼드") String name,
        @NotNull @Schema(description = "게임 키", example = "pubg") String game,
        @Nullable
                @Schema(
                        description = "맵 키. 선택하지 않으면 `null`",
                        example = "erangel",
                        requiredMode = RequiredMode.REQUIRED)
                String map,
        @NotNull @Schema(description = "현재 인원수", example = "3") Integer participants,
        @NotNull @Schema(description = "정원", example = "4") Integer capacity,
        @NotNull @Schema(description = "참여자들이 쓰는 언어") List<Lang> langs,
        @NotNull @Schema(description = "링크 코드. `POST /invites/{code}/join`에 사용", example = "k7Qx2m")
                String inviteCode,
        @Nullable
                @JsonInclude(JsonInclude.Include.NON_NULL)
                @Schema(description = "사이드바 조회 시에만 포함하는 현재 음성 참여자")
                List<VoiceParticipant> voiceParticipants) {
    record VoiceParticipant(
            @NotNull @Schema(description = "방 안에서 쓰는 참여자 번호") Integer number,
            @NotNull @Schema(description = "이 방에서 쓰는 닉네임") String nickname,
            @NotNull @Schema(description = "말하기 언어") Lang speakLang) {}
}
