package com.pingpong.api.chat;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Null;
import java.util.List;

record SendMessageRequest(
        @NotNull
                @Schema(
                        description = "브라우저가 만든 고유 ID. 재전송할 때 같은 값을 보내면 중복 저장하지 않음",
                        example = "<UUID>")
                String clientMessageId,
        @Schema(description = "본문. 첨부 파일이 없으면 필수", example = "9시에 모여요 <@u_2>") String text,
        @Schema(description = "답장할 메시지 ID") String replyToId,
        @Schema(description = "스레드 첫 메시지 ID") String threadRootId,
        @Schema(description = "첨부할 파일 ID. `POST /files`로 등록한 값 (제안)") List<String> fileIds,
        @Null @Schema(hidden = true) Object messageType,
        @Null @Schema(hidden = true) Object roomInvite,
        Boolean shareToChannel) {}
