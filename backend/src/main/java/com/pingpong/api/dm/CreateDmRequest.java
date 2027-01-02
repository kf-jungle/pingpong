package com.pingpong.api.dm;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import org.jspecify.annotations.Nullable;

record CreateDmRequest(
        @NotNull @Schema(description = "나를 제외한 참여자의 사용자 ID. 1명이면 1:1, 2명 이상이면 그룹. 중복 없이 1~9명")
                List<@NotBlank @Pattern(regexp = "[^\\x00]+") String> userIds,
        @Nullable
                @Schema(
                        description = "그룹 이름. 1~26자. 생략하면 이름 없는 그룹. 1:1에는 보낼 수 없음",
                        example = "주말 스쿼드")
                String name) {}
