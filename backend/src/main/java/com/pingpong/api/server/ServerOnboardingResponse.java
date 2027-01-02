package com.pingpong.api.server;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import org.jspecify.annotations.Nullable;

@Schema(description = "가입 안내. 조회한 멤버에 따라 `rules_unread`와 `can_edit`이 다르다.")
record ServerOnboardingResponse(
        @Nullable @Schema(description = "이용 규칙. 없으면 `null`", example = "팀원을 존중해 주세요.") String rules,
        @NotNull @Schema(description = "규칙을 고칠 때마다 오르는 번호. 규칙을 쓴 적이 없으면 0", example = "2")
                Integer rulesVersion,
        @Schema(description = "규칙이 생기거나 바뀐 뒤 아직 읽지 않았는지") boolean rulesUnread,
        @Schema(description = "가입 안내를 고칠 수 있는지. 소유자와 관리자만 `true`") boolean canEdit,
        @Nullable
                @Schema(
                        description = "환영 글을 올릴 채널. 고르지 않았거나 `can_edit`이 `false`이면 `null`",
                        example = "c_1")
                String welcomeChannelId,
        @Nullable
                @Schema(
                        description = "환영 문구. 없거나 `can_edit`이 `false`이면 `null`",
                        example = "편하게 인사해 주세요!")
                String welcomeText) {}
