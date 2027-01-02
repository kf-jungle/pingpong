package com.pingpong.api.server;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.pingpong.api.server.ChannelGrants.Action;
import com.pingpong.api.server.ChannelGrants.Audience;
import com.pingpong.api.server.ChannelGrants.Grant;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

public record ChannelPermissionRequest(
        @Schema(allowableValues = {"replace", "reset"}) String operation,
        @Schema(pattern = "[0-9a-f]{64}") String version,
        @Nullable Boolean isPrivate,
        @Nullable List<ChannelPermissionRule> rules) {
    private record Key(String action, String audience, String targetId) {}

    // 빈 규칙과 실수로 누락한 필드를 구분한다. 잘못된 값이 전체 삭제나 허용으로 바뀌면 안 된다.
    @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
    static ChannelPermissionRequest parse(JsonNode input) {
        var version = input.path("version");
        var operation = input.path("operation");
        if (!version.isString()
                || !version.asString().matches("[0-9a-f]{64}")
                || !operation.isString()) throw new IllegalArgumentException("권한 변경 요청 형식 오류");
        if (operation.asString().equals("reset") && input.size() == 2)
            return new ChannelPermissionRequest("reset", version.asString(), null, null);
        var hidden = input.path("is_private");
        var rules = input.path("rules");
        if (!operation.asString().equals("replace")
                || input.size() != 4
                || !hidden.isBoolean()
                || !rules.isArray()) throw new IllegalArgumentException("권한 교체 요청 형식 오류");
        var keys = new HashSet<Key>();
        var parsed = new ArrayList<ChannelPermissionRule>();
        for (var item : rules) {
            var rule = ChannelPermissionRule.parse(item);
            if (!keys.add(new Key(rule.action(), rule.audience(), rule.targetId())))
                throw new IllegalArgumentException("대상과 동작이 중복됩니다.");
            parsed.add(rule);
        }
        return new ChannelPermissionRequest(
                "replace", version.asString(), hidden.asBoolean(), List.copyOf(parsed));
    }
}

record ChannelPermissionRule(
        @Schema(allowableValues = {"read", "write"}) String action,
        @Schema(allowableValues = {"everyone", "admin", "role", "user"}) String audience,
        @Nullable String targetId,
        boolean allowed) {
    static ChannelPermissionRule parse(JsonNode item) {
        var action = item.path("action");
        var audience = item.path("audience");
        var id = item.path("target_id");
        var allowed = item.path("allowed");
        if (item.size() != 4
                || !action.isString()
                || !Set.of("read", "write").contains(action.asString())
                || !audience.isString()
                || !Set.of("everyone", "admin", "role", "user").contains(audience.asString())
                || !allowed.isBoolean()) throw new IllegalArgumentException("채널 규칙 형식 오류");
        boolean named = Set.of("user", "role").contains(audience.asString());
        if (named
                ? !id.isString() || id.asString().isBlank() || id.asString().indexOf(0) >= 0
                : !id.isNull()) throw new IllegalArgumentException("채널 규칙 대상 오류");
        return new ChannelPermissionRule(
                action.asString(),
                audience.asString(),
                named ? id.asString() : null,
                allowed.asBoolean());
    }

    Grant grant() {
        return new Grant(
                Action.valueOf(action.toUpperCase(Locale.ROOT)),
                Audience.valueOf(audience.toUpperCase(Locale.ROOT)),
                targetId,
                allowed);
    }

    static ChannelPermissionRule from(Grant grant) {
        return new ChannelPermissionRule(
                grant.action().name().toLowerCase(Locale.ROOT),
                grant.audience().name().toLowerCase(Locale.ROOT),
                grant.targetId(),
                grant.allowed());
    }
}
