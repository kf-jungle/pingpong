package com.pingpong.api.profile;

import com.pingpong.api.common.Lang;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;

/** 생략한 필드는 그대로 둔다. avatarFileId 는 null 이면 사진 삭제인데, 이 형식으로는 생략과 구분되지 않아 구현할 때 처리해야 한다. */
record UpdateProfileRequest(
        @Nullable @Schema(description = "새 닉네임. 식별번호는 바뀌지 않는다", example = "민수") String nickname,
        @Nullable @Schema(description = "발화 언어") Lang speakLang,
        @Nullable @Schema(description = "수신 언어") Lang listenLang,
        @Nullable @Schema(description = "화면에 보이는 회원 ID. 로그인한 회원과 다르면 거부한다") String expectedUserId,
        @Nullable @Schema(description = "AI 음성 처리 동의. `false`면 참여 중인 방에서 나간다") Boolean aiProcessing,
        @Nullable
                @Schema(
                        description = "동의할 때 본 안내의 버전. `ai_processing`이 `true`면 필수다",
                        example = MemberAccounts.NOTICE_VERSION)
                String noticeVersion,
        @Nullable @Schema(description = "`POST /files`로 올린 이미지의 `file_id`. 아직 받지 않는다")
                String avatarFileId,
        @Nullable
                @Pattern(regexp = Presence.CHOICES)
                @Schema(
                        description = "활동 상태. `offline`이면 접속해 있어도 다른 사람에게 오프라인으로 보인다",
                        allowableValues = {"online", "away", "in_game", "dnd", "offline"})
                String status,
        @Nullable @Schema(description = "자기소개 190자 이하. 줄바꿈을 쓸 수 있다. 빈 문자열이면 지운다") String bio,
        @Nullable @Schema(description = "상태 메시지 60자 이하 한 줄. 빈 문자열이면 지운다") String statusMessage) {}
