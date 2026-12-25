package com.pingpong.api.room;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

@Schema(description = "방 요약. 공개 파티 목록과 초대 정보 조회가 함께 쓴다.")
record RoomSummaryResponse(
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
        @NotNull @Schema(description = "참여자들이 쓰는 언어") List<Lang> langs) {}
