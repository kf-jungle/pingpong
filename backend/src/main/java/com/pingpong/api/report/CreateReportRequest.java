package com.pingpong.api.report;

import static com.pingpong.api.report.CreateReportRequest.TargetType.MESSAGE;
import static com.pingpong.api.report.CreateReportRequest.TargetType.SERVER;
import static com.pingpong.api.report.CreateReportRequest.TargetType.USER;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

record CreateReportRequest(
        @NotNull @Schema(description = "신고 창을 연 회원 ID. 세션과 일치하는지 확인할 때만 사용") String expectedUserId,
        @NotNull TargetType targetType,
        @Nullable @Schema(description = "대상 ID. 음성 발언은 방 참여자 ID로 대신 지정할 수 있다") String targetId,
        @Nullable @Schema(description = "음성 발언 신고에만 사용하는 방 참여자 ID. target_id와 동시에 보낼 수 없다")
                String targetParticipantId,
        @Nullable @Schema(description = "단일 사유. reason_codes와 동시에 지정할 수 없다") ReasonCode reasonCode,
        @Nullable @Schema(description = "중복 없는 사유 한 개 이상. reason_code와 동시에 지정할 수 없다")
                List<ReasonCode> reasonCodes,
        @Nullable @Schema(description = "기타 사유는 필수", maxLength = 500) String description,
        @Nullable @Schema(description = "계정 신고는 기본 PROFILE. 서버와 메시지는 서버에서 판정")
                ContextType contextType,
        @Nullable @Schema(description = "음성 신고의 방 ID") String contextRoomId,
        @Nullable @Schema(description = "채팅·DM에서 계정을 신고할 때의 채널 ID") String contextChannelId) {

    private static final Set<String> FIELDS =
            Set.of(
                    "expected_user_id",
                    "target_type",
                    "target_id",
                    "target_participant_id",
                    "reason_code",
                    "reason_codes",
                    "description",
                    "context_type",
                    "context_room_id",
                    "context_channel_id");

    // enum 순번이나 신고자·원문 등 서버가 정하는 필드를 입력으로 받아들이지 않는다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static CreateReportRequest parse(JsonNode input) {
        if (!input.isObject() || !FIELDS.containsAll(input.propertyNames()))
            throw new IllegalArgumentException("신고 요청 형식 오류");
        var expected = text(input, "expected_user_id");
        if (expected == null || blank(expected))
            throw new IllegalArgumentException("신고 창을 연 회원 ID 누락");
        var type = text(input, "target_type");
        if (input.has("reason_code") == input.has("reason_codes"))
            throw new IllegalArgumentException("신고 사유 필드는 하나만 지정해야 합니다");
        var reason = text(input, "reason_code");
        var reasons = input.has("reason_codes") ? parseReasons(input.get("reason_codes")) : null;
        var context = text(input, "context_type");
        if (type == null || (reason == null && reasons == null))
            throw new IllegalArgumentException("신고 대상과 사유 누락");
        return new CreateReportRequest(
                expected,
                TargetType.valueOf(type),
                text(input, "target_id"),
                text(input, "target_participant_id"),
                reason == null ? null : ReasonCode.valueOf(reason),
                reasons,
                text(input, "description"),
                context == null ? null : ContextType.valueOf(context),
                text(input, "context_room_id"),
                text(input, "context_channel_id"));
    }

    private static List<ReasonCode> parseReasons(JsonNode input) {
        if (!input.isArray() || input.isEmpty())
            throw new IllegalArgumentException("신고 사유 배열 형식 오류");
        var reasons = new LinkedHashSet<ReasonCode>();
        for (var value : input) {
            if (!value.isString() || !reasons.add(ReasonCode.valueOf(value.asString())))
                throw new IllegalArgumentException("신고 사유 형식 오류 또는 중복");
        }
        return List.copyOf(reasons);
    }

    List<ReasonCode> reasons() {
        return reasonCodes == null ? List.of(reasonCode) : reasonCodes;
    }

    private static @Nullable String text(JsonNode input, String field) {
        var node = input.get(field);
        if (node == null || node.isNull()) return null;
        if (!node.isString() || node.asString().indexOf('\0') >= 0)
            throw new IllegalArgumentException("신고 문자열 형식 오류");
        return node.asString();
    }

    enum TargetType {
        USER,
        MESSAGE,
        SERVER
    }

    enum ContextType {
        PROFILE,
        PARTY_VOICE,
        SERVER_VOICE,
        SERVER_CHAT,
        DM,
        SERVER
    }

    enum ReasonCode {
        ABUSIVE_LANGUAGE(USER, MESSAGE),
        HARASSMENT(USER),
        HATE_SPEECH(USER, MESSAGE, SERVER),
        SEXUAL_HARASSMENT(USER),
        THREAT(USER, MESSAGE),
        IMPERSONATION(USER),
        DISRUPTIVE_BEHAVIOR(USER),
        SEXUAL_CONTENT(MESSAGE, SERVER),
        SPAM(MESSAGE),
        SCAM(MESSAGE, SERVER),
        PRIVACY_VIOLATION(MESSAGE),
        ILLEGAL_ACTIVITY(SERVER),
        INAPPROPRIATE_CONTENT(SERVER),
        OTHER(USER, MESSAGE, SERVER);

        private final Set<TargetType> targets;

        ReasonCode(TargetType... targets) {
            this.targets = Set.of(targets);
        }
    }

    void validate(String reporterId) {
        if ((targetId == null) == (targetParticipantId == null)
                || (targetId != null && targetId.isBlank())
                || (targetParticipantId != null
                        && (!voiceReport() || targetParticipantId.isBlank()))
                || reasons().stream().anyMatch(code -> !code.targets.contains(targetType))
                || (targetType == USER && reporterId.equals(targetId))
                || (reasons().contains(ReasonCode.OTHER)
                        && (description == null || blank(description)))
                || (description != null
                        && description.codePointCount(0, description.length()) > 500)
                || !validContext()) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
    }

    boolean voiceReport() {
        return targetType == USER
                && (contextType == ContextType.PARTY_VOICE
                        || contextType == ContextType.SERVER_VOICE);
    }

    CreateReportRequest forMember(String userId) {
        return new CreateReportRequest(
                expectedUserId,
                USER,
                userId,
                null,
                reasonCode,
                reasonCodes,
                description,
                contextType,
                contextRoomId,
                contextChannelId);
    }

    // PostgreSQL의 공백 판정에는 Java isBlank()가 놓치는 NEL(U+0085)도 포함된다.
    private static boolean blank(String text) {
        return text.codePoints()
                .allMatch(c ->
                        Character.isWhitespace(c)
                                || Character.isSpaceChar(c)
                                || c == 0x85
                                || c == 0xFEFF);
    }

    private boolean validContext() {
        boolean noIds = contextRoomId == null && contextChannelId == null;
        return switch (targetType) {
            case SERVER -> noIds && (contextType == null || contextType == ContextType.SERVER);
            case MESSAGE -> noIds && contextType == null;
            case USER ->
                    switch (contextType) {
                        case null -> noIds;
                        case PROFILE -> noIds;
                        case PARTY_VOICE, SERVER_VOICE ->
                                contextChannelId == null
                                        && contextRoomId != null
                                        && !contextRoomId.isBlank();
                        case DM, SERVER_CHAT ->
                                contextRoomId == null
                                        && contextChannelId != null
                                        && !contextChannelId.isBlank();
                        case SERVER -> false;
                    };
        };
    }
}
