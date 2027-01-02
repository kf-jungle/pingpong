package com.pingpong.api.server;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import org.jspecify.annotations.Nullable;

record DiscoverServerResponse(
        @Schema(example = "s_2") String serverId,
        @Schema(example = "배틀그라운드 공식") String name,
        @Nullable @Schema(description = "대표 게임 키. 고르지 않았으면 `null`", example = "pubg") String game,
        @Schema(description = "항상 `public`") Visibility visibility,
        @Schema(description = "공식 서버 여부") Boolean official,
        @Schema(example = "312") Integer memberCount,
        @Schema(description = "멤버가 말하는 언어. 쓰는 사람이 많은 순서") List<Lang> langs,
        @Nullable @Schema(description = "이용 규칙. 없으면 `null`", example = "팀원을 존중해 주세요.") String rules,
        @Schema(description = "규칙의 번호. 가입할 때 동의한 번호로 보낸다", example = "2") Integer rulesVersion) {}
