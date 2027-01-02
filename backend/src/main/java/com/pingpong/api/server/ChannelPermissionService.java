package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ChannelPermissionService {
    private final ChannelGrants grants;

    ChannelPermissionService(ChannelGrants grants) {
        this.grants = grants;
    }

    @Transactional(readOnly = true)
    public ChannelPermissionResponse get(String actor, String channelId) {
        var server = grants.textServer(actor, channelId);
        return ChannelPermissionResponse.from(channelId, grants.all(actor, server, channelId));
    }

    @Transactional
    public ChannelPermissionResponse update(
            String actor, String channelId, ChannelPermissionRequest request) {
        var server = grants.textServer(actor, channelId);
        grants.lockForUpdate(actor, server, channelId);
        // 잠금을 기다리는 동안 앞 요청이 커밋한 버전까지 다시 읽는다.
        var current = grants.all(actor, server, channelId);
        if (!ChannelPermissionResponse.from(channelId, current).version().equals(request.version()))
            throw new ApiException(ErrorCode.CHANNEL_PERMISSIONS_CHANGED);
        if (request.operation().equals("reset")) {
            grants.reset(actor, server, channelId);
        } else {
            var rules =
                    request.rules().stream()
                            .map(ChannelPermissionRule::grant)
                            .collect(Collectors.toSet());
            grants.checkTargets(server, rules);
            grants.replace(actor, server, channelId, request.isPrivate(), rules);
        }
        return ChannelPermissionResponse.from(channelId, grants.all(actor, server, channelId));
    }
}
