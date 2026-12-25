package com.pingpong.api.server;

import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Visibility;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

record DiscoverServerResponse(
        @Schema(example = "s_2") String serverId,
        @Schema(example = "배틀그라운드 공식") String name,
        @Schema(description = "게임 키", example = "pubg") String game,
        @Schema Visibility visibility,
        @Schema(description = "공식 서버 여부") Boolean official,
        @Schema(example = "312") Integer memberCount,
        @Schema List<Lang> langs) {}
