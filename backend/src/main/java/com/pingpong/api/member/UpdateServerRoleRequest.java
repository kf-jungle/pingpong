package com.pingpong.api.member;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.common.Names;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

record CreateServerRoleRequest(
        @NotNull @Schema(minLength = 1, maxLength = 40) String name,
        @NotNull @Schema(example = "#3366cc") String color,
        boolean manageMembers,
        boolean manageChannels,
        boolean createInvites,
        boolean manageGlossary) {
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static CreateServerRoleRequest parse(JsonNode input) {
        var values = UpdateServerRoleRequest.parse(input);
        if (values.name() == null
                || values.color() == null
                || values.manageMembers() == null
                || values.manageChannels() == null
                || values.createInvites() == null
                || values.manageGlossary() == null
                || values.position() != null) {
            throw new IllegalArgumentException("역할 생성 요청 형식 오류");
        }
        return new CreateServerRoleRequest(
                values.name(),
                values.color(),
                values.manageMembers(),
                values.manageChannels(),
                values.createInvites(),
                values.manageGlossary());
    }
}

record UpdateServerRoleRequest(
        @Nullable @Schema(minLength = 1, maxLength = 40) String name,
        @Nullable @Schema(example = "#3366cc") String color,
        @Nullable Boolean manageMembers,
        @Nullable Boolean manageChannels,
        @Nullable Boolean createInvites,
        @Nullable Boolean manageGlossary,
        @Nullable @Schema(minimum = "1") Integer position) {
    private static final Set<String> FIELDS =
            Set.of(
                    "name",
                    "color",
                    "manage_members",
                    "manage_channels",
                    "create_invites",
                    "manage_glossary",
                    "position");

    // 권한 변경은 생략과 잘못된 값을 구분하고, 문자열·숫자를 불리언으로 바꾸지 않는다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static UpdateServerRoleRequest parse(JsonNode input) {
        if (!input.isObject()
                || input.isEmpty()
                || !FIELDS.containsAll(input.propertyNames())
                || (input.has("name") && !input.get("name").isString())
                || (input.has("color") && !input.get("color").isString())
                || (input.has("manage_members") && !input.get("manage_members").isBoolean())
                || (input.has("manage_channels") && !input.get("manage_channels").isBoolean())
                || (input.has("create_invites") && !input.get("create_invites").isBoolean())
                || (input.has("manage_glossary") && !input.get("manage_glossary").isBoolean())
                || (input.has("position")
                        && (!input.get("position").isInt()
                                || input.get("position").intValue() < 1))) {
            throw new IllegalArgumentException("역할 수정 요청 형식 오류");
        }
        String name = input.has("name") ? Names.trim(input.get("name").asString()) : null;
        String color = input.has("color") ? input.get("color").asString() : null;
        if ((name != null && Names.invalid(name, 40))
                || (color != null && !color.matches("#[0-9A-Fa-f]{6}"))) {
            throw new IllegalArgumentException("역할 이름 또는 색상 오류");
        }
        return new UpdateServerRoleRequest(
                name,
                color,
                input.has("manage_members") ? input.get("manage_members").asBoolean() : null,
                input.has("manage_channels") ? input.get("manage_channels").asBoolean() : null,
                input.has("create_invites") ? input.get("create_invites").asBoolean() : null,
                input.has("manage_glossary") ? input.get("manage_glossary").asBoolean() : null,
                input.has("position") ? input.get("position").intValue() : null);
    }
}
