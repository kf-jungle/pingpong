package com.pingpong.api.dm;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.List;

record AddDmMembersRequest(
        @NotNull @Schema(description = "추가할 사용자 ID. 본인을 빼고 중복 없이 1~9명")
                List<@NotBlank @Pattern(regexp = "[^\\x00]+") String> userIds) {}
