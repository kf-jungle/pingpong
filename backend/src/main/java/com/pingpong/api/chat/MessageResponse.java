package com.pingpong.api.chat;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.pingpong.api.common.Lang;
import com.pingpong.api.file.FileResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;

@Schema(description = "메시지.")
public record MessageResponse(
        @NotNull @Schema(description = "메시지 ID", example = "m_1") String messageId,
        @NotNull @Schema(description = "채널 또는 DM ID", example = "c_1") String channelId,
        @NotNull @Schema(description = "작성자") MessageAuthor author,
        @NotNull @Schema(description = "본문. 멘션은 `<@user_id>` 형식", example = "9시에 모여요 <@u_2>")
                String text,
        @NotNull @Schema(description = "본문 언어") Lang lang,
        @Nullable @Schema(description = "답장 대상 메시지 ID", requiredMode = RequiredMode.REQUIRED)
                String replyToId,
        @Nullable @Schema(description = "스레드 첫 메시지 ID", requiredMode = RequiredMode.REQUIRED)
                String threadRootId,
        @NotNull @Schema(description = "첨부 파일. 없으면 빈 배열") List<FileResponse> files,
        @NotNull @Schema(description = "이모지 반응. 없으면 빈 배열") List<MessageReaction> reactions,
        @NotNull @Schema(description = "상단 고정 여부") Boolean pinned,
        @Nullable
                @Schema(
                        description = "마지막 수정 시각. 수정한 적이 없으면 `null`",
                        requiredMode = RequiredMode.REQUIRED)
                Instant editedAt,
        @NotNull @Schema(description = "작성 시각") Instant createdAt,
        @NotNull @Schema(description = "채널별 저장 순번", example = "1") String channelSeq,
        @Nullable
                @JsonInclude(JsonInclude.Include.NON_NULL)
                @Schema(
                        description =
                                "일반 글이면 생략한다. `PIN_NOTICE`: 고정 알림, `ROOM_INVITE`: 파티 초대, `MEMBER_JOINED`: 작성자가 서버에 들어옴. `text`는 환영 문구이며 없으면 빈 문자열")
                String messageType,
        @Nullable @JsonInclude(JsonInclude.Include.NON_NULL) RoomInvite roomInvite,
        @Nullable @JsonInclude(JsonInclude.Include.NON_NULL) PinNotice pinNotice,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) long reactionVersion,
        @Nullable @JsonInclude(JsonInclude.Include.NON_NULL) Quote quote,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) int replyCount,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean deleted,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean shared,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean sharedLater,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean roleMention,
        @Nullable @JsonInclude(JsonInclude.Include.NON_NULL) String threadSeq) {
    public record Quote(String seq, String nickname, String text, boolean edited) {}

    public record PinNotice(String targetId, String targetSeq, boolean released) {}

    public MessageResponse forViewer(List<MessageReaction> items, boolean role) {
        return new MessageResponse(
                messageId,
                channelId,
                author,
                text,
                lang,
                replyToId,
                threadRootId,
                files,
                items,
                pinned,
                editedAt,
                createdAt,
                channelSeq,
                messageType,
                roomInvite,
                pinNotice,
                reactionVersion,
                quote,
                replyCount,
                deleted,
                shared,
                sharedLater,
                role,
                threadSeq);
    }

    public record RoomInvite(String inviteId, String roomId, String roomName, String status) {}
}
