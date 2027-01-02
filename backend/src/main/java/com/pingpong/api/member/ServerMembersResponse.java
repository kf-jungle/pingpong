package com.pingpong.api.member;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.List;

record ServerMembersResponse(
        @NotNull String serverId,
        @NotNull String serverName,
        @Schema(description = "요청자가 관리자 지정·회수 가능") boolean canAssignAdmin,
        @NotNull List<Member> members) {

    record Member(
            @NotNull String userId,
            @NotNull @Schema(description = "이 서버에서 보이는 이름. 정하지 않았으면 기본 닉네임") String nickname,
            @NotNull @Schema(description = "기본 닉네임. `tag`와 함께 계정을 구별한다") String accountNickname,
            @NotNull String tag,
            @NotNull @Schema(allowableValues = {"owner", "admin", "member"}) String role,
            @Schema(description = "읽을 수 있는 서버 채널에서 해당 작성자의 텍스트 삭제 가능") boolean canDeleteMessages,
            @NotNull @Schema(description = "우선순위 순 사용자 정의 역할 ID") List<String> roleIds,
            @NotNull
                    @Schema(
                            description = "지금 보이는 활동 상태. 접속하지 않았거나 차단한 사이면 `offline`",
                            allowableValues = {"online", "away", "in_game", "dnd", "offline"})
                    String status) {}
}
