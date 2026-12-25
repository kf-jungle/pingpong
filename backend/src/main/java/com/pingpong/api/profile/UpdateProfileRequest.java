package com.pingpong.api.profile;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;

/** 생략한 필드는 그대로 둔다. avatarFileId 는 null 이면 사진 삭제인데, 이 형식으로는 생략과 구분되지 않아 구현할 때 처리해야 한다. */
record UpdateProfileRequest(
        @Schema(description = "새 닉네임", example = "민수") String nickname,
        @Nullable @Schema(description = "`POST /files`로 올린 이미지의 `file_id`. `null`이면 사진 삭제 (제안)")
                String avatarFileId,
        @Schema(description = "활동 상태. 값 목록은 미정") String status) {}
