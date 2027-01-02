package com.pingpong.api.server;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.ChannelCalls;
import com.pingpong.api.server.ChannelGrants.Action;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ChannelPermissionService {
    private final ChannelGrants grants;
    private final ChannelCalls calls;

    ChannelPermissionService(ChannelGrants grants, ChannelCalls calls) {
        this.grants = grants;
        this.calls = calls;
    }

    @Transactional(readOnly = true)
    public ChannelPermissionResponse get(String actor, String channelId) {
        var server = grants.owned(actor, channelId).serverId();
        return ChannelPermissionResponse.from(channelId, grants.all(actor, server, channelId));
    }

    @Transactional
    public ChannelPermissionResponse update(
            String actor, String channelId, ChannelPermissionRequest request) {
        var channel = grants.owned(actor, channelId);
        var server = channel.serverId();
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
            // 음성 채널에는 쓸 곳이 없다. 저장해 두면 나중에 채팅이 생길 때 뜻하지 않게 살아난다.
            if (channel.type().equals("voice")
                    && rules.stream().anyMatch(rule -> rule.action() != Action.READ))
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            grants.checkTargets(server, rules);
            grants.replace(actor, server, channelId, request.isPrivate(), rules);
        }
        calls.leaveHidden(server);
        return ChannelPermissionResponse.from(channelId, grants.all(actor, server, channelId));
    }
}
