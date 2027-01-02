package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.server.ChannelGrants.Action;
import com.pingpong.api.server.ChannelGrants.Settings;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import tools.jackson.databind.json.JsonMapper;

public record ChannelPermissionResponse(
        String channelId,
        boolean configured,
        boolean isPrivate,
        List<ChannelPermissionRule> rules,
        String version) {
    static ChannelPermissionResponse from(String channelId, Settings settings) {
        // 읽기·쓰기만 다루는 API로 접속·발언 규칙을 읽거나 전체 교체하면서 지우지 않는다.
        if (settings.grants().stream()
                .anyMatch(g -> g.action() != Action.READ && g.action() != Action.WRITE))
            throw new ApiException(ErrorCode.FORBIDDEN);
        var rules =
                settings.grants().stream()
                        .map(ChannelPermissionRule::from)
                        .sorted(
                                Comparator.comparing(ChannelPermissionRule::action)
                                        .thenComparing(ChannelPermissionRule::audience)
                                        .thenComparing(
                                                ChannelPermissionRule::targetId,
                                                Comparator.nullsFirst(Comparator.naturalOrder())))
                        .toList();
        // 역할 삭제·탈퇴로 규칙이 연쇄 삭제되어도 버전이 바뀌도록 실제 저장값을 사용한다.
        var data =
                JsonMapper.shared()
                        .writeValueAsBytes(
                                List.of(
                                        channelId,
                                        settings.configured(),
                                        settings.privateChannel(),
                                        rules));
        try {
            var version =
                    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
            return new ChannelPermissionResponse(
                    channelId, settings.configured(), settings.privateChannel(), rules, version);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
