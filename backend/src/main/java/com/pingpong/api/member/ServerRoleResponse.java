package com.pingpong.api.member;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record ServerRoleResponse(
        @NotNull String roleId,
        @NotNull String name,
        @NotNull String color,
        @Schema(description = "1이 가장 높은 사용자 정의 역할") int position,
        boolean manageMembers,
        boolean manageChannels,
        @Schema(description = "서버 초대 링크를 만들고 볼 수 있다") boolean createInvites,
        @Schema(description = "서버 용어집을 저장하고 지울 수 있다") boolean manageGlossary) {}

record ServerRolesResponse(@NotNull String serverId, @NotNull List<ServerRoleResponse> roles) {}
