package com.pingpong.api.room;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

public record RoomParticipantResponse(
        @NotNull @Schema(description = "참여자 ID", example = "p_1") String participantId,
        @NotNull @Schema(description = "방 안에서 쓰는 참여자 번호", example = "1") Integer number,
        @NotNull @Schema(description = "닉네임", example = "민수") String nickname,
        @NotNull @Schema(description = "발화 언어") Lang speakLang) {}
