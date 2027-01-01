package com.pingpong.api.dm;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.List;

record CreateDmRequest(
        @NotNull @Schema(description = "나를 제외한 참여자의 사용자 ID. 1명이면 1:1, 2명 이상이면 그룹. 중복 없이 1~9명")
                List<@NotBlank @Pattern(regexp = "[^\\x00]+") String> userIds) {}
