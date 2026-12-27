package com.pingpong.api.room;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.consent.Consents;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

record CreateRoomRequest(
        @NotNull @Schema(description = "발화 언어. `ko`, `en`, `ja`, `zh`") Lang speakLang,
        @NotNull @Schema(description = "수신 언어. `ko`, `en`, `ja`, `zh`") Lang listenLang,
        @NotNull @Valid @Schema(description = "동의 항목") Consents consents,
        @Schema(description = "등록한 목소리 샘플 ID. 생략하거나 샘플 사용에 동의하지 않으면 기본 음성 사용", example = "vs_123")
                String voiceSampleId,
        @NotNull @Schema(description = "방 이름", example = "에란겔 스쿼드") String name,
        @NotNull @Schema(description = "게임 키. `GET /games`의 `game` 값", example = "pubg")
                String game,
        @Nullable @Schema(description = "맵 키. 선택하지 않으면 생략", example = "erangel") String map,
        @NotNull @Schema(description = "정원. 허용 범위는 미정", example = "4") Integer capacity,
        @NotNull @Schema(description = "공개 범위. `public`, `private`") Visibility visibility,
        @NotNull @Schema(description = "방에서 사용할 닉네임", example = "민수") String nickname,
        @Pattern(regexp = EntryRequest.UUID_V4)
                @Schema(description = "응답 유실 시 같은 요청에 재사용할 UUID v4. 생략하면 복구하지 않는다.")
                @Nullable String requestId) {
    public CreateRoomRequest {
        voiceSampleId = Consents.allowedSampleId(consents, voiceSampleId);
    }

    CreateRoomRequest(
            Lang speakLang,
            Lang listenLang,
            Consents consents,
            String voiceSampleId,
            String name,
            String game,
            @Nullable String map,
            Integer capacity,
            Visibility visibility,
            String nickname) {
        this(
                speakLang,
                listenLang,
                consents,
                voiceSampleId,
                name,
                game,
                map,
                capacity,
                visibility,
                nickname,
                null);
    }
}
