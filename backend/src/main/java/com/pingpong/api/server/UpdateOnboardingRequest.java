package com.pingpong.api.server;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.Names;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

record UpdateOnboardingRequest(
        @Nullable
                @Schema(description = "이용 규칙. 1000자까지. 비었거나 `null`이면 지운다", example = "팀원을 존중해 주세요.")
                String rules,
        @Nullable
                @Schema(
                        description = "환영 글을 올릴 이 서버의 문자 채널 ID. `null`이면 환영 글을 올리지 않는다",
                        example = "c_1")
                String welcomeChannelId,
        @Nullable
                @Schema(description = "환영 문구. 300자까지. 비었거나 `null`이면 지운다", example = "편하게 인사해 주세요!")
                String welcomeText,
        @Schema(hidden = true) Set<String> fields) {
    static final String RULES = "rules";
    static final String WELCOME_CHANNEL = "welcome_channel_id";
    static final String WELCOME_TEXT = "welcome_text";
    private static final Set<String> FIELDS = Set.of(RULES, WELCOME_CHANNEL, WELCOME_TEXT);
    private static final int MAX_RULES_LENGTH = 1000;
    private static final int MAX_WELCOME_LENGTH = 300;

    // 생략한 값과 null을 구분한다. 두 사람이 서로 다른 값을 고쳐도 먼저 저장한 값을 되돌리지 않는다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static UpdateOnboardingRequest parse(JsonNode input) {
        if (!input.isObject() || input.isEmpty() || !FIELDS.containsAll(input.propertyNames())) {
            throw new IllegalArgumentException("가입 안내 수정 요청 형식 오류");
        }
        return new UpdateOnboardingRequest(
                text(input, RULES, MAX_RULES_LENGTH),
                text(input, WELCOME_CHANNEL, Integer.MAX_VALUE),
                text(input, WELCOME_TEXT, MAX_WELCOME_LENGTH),
                Set.copyOf(input.propertyNames()));
    }

    boolean changes(String field) {
        return fields.contains(field);
    }

    /** 비었으면 {@code null}로 바꾼다. */
    private static @Nullable String text(JsonNode input, String field, int maxLength) {
        if (!input.hasNonNull(field)) return null;
        if (!input.get(field).isString()) throw new IllegalArgumentException("글이 아닌 값");
        var value = Names.trim(input.get(field).asString());
        if (value.isEmpty()) return null;
        if (Names.invalid(value, maxLength)) throw new IllegalArgumentException("저장할 수 없는 글");
        return value;
    }
}
