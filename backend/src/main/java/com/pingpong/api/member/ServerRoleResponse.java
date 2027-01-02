package com.pingpong.api.member;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import org.jspecify.annotations.Nullable;

record ServerRoleResponse(
        @NotNull String roleId,
        @NotNull String name,
        @NotNull String color,
        @Schema(description = "1이 가장 높은 사용자 정의 역할") int position,
        boolean manageMembers,
        boolean manageChannels,
        @Schema(description = "서버 초대 링크를 만들고 볼 수 있다") boolean createInvites,
        @Schema(description = "서버 용어집을 저장하고 지울 수 있다") boolean manageGlossary,
        @JsonInclude(JsonInclude.Include.NON_NULL)
                @Nullable
                @Schema(description = "메시지 삭제 위임 여부. 소유자에게만 표시")
                Boolean manageMessages,
        @JsonInclude(JsonInclude.Include.NON_NULL)
                @Nullable
                @Schema(description = "메시지 고정 위임 여부. 소유자에게만 표시")
                Boolean pinMessages) {}

record ServerRolesResponse(@NotNull String serverId, @NotNull List<ServerRoleResponse> roles) {}
