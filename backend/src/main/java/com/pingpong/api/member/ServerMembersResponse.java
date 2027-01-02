package com.pingpong.api.member;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;

record ServerMembersResponse(
        @NotNull String serverId,
        @NotNull String serverName,
        @Schema(description = "요청자가 관리자 지정·회수 가능") boolean canAssignAdmin,
        @Schema(description = "요청자가 차단 목록 조회 가능") boolean canModerate,
        @NotNull List<Member> members) {

    record Member(
            @NotNull String userId,
            @NotNull String nickname,
            @NotNull String tag,
            @NotNull @Schema(allowableValues = {"owner", "admin", "member"}) String role,
            @NotNull @Schema(description = "우선순위 순 사용자 정의 역할 ID") List<String> roleIds,
            @Schema(description = "현재 요청자가 이 멤버를 제재할 수 있음") boolean canModerate,
            @Schema(description = "본인 또는 제재 가능한 대상의 유효한 타임아웃 만료 시각", nullable = true)
                    Instant timeoutUntil) {}
}
