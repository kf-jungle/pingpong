package com.pingpong.api.profile;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

@Schema(description = "사용자.")
public record UserResponse(
        @NotNull @Schema(description = "사용자 ID", example = "u_1") String userId,
        @NotNull @Schema(description = "닉네임", example = "민수") String nickname,
        @NotNull
                @Pattern(regexp = "^\\d{4}$")
                @Schema(description = "식별번호 4자리. 앞자리 0을 유지하는 문자열", example = "0427")
                String tag,
        @Nullable
                @Schema(description = "프로필 사진 주소. 없으면 `null`", requiredMode = RequiredMode.REQUIRED)
                String avatarUrl,
        @JsonInclude(JsonInclude.Include.NON_NULL)
                @Schema(
                        description = "활동 상태. 내 정보, 친구 목록, 서버 멤버에만 포함. `online` 외의 값은 미정",
                        example = "online")
                String status,
        @JsonInclude(JsonInclude.Include.NON_NULL) @Schema(description = "비밀번호 설정 여부. 내 정보에만 포함")
                Boolean hasPassword) {}
