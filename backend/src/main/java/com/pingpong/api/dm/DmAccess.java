package com.pingpong.api.dm;

import com.pingpong.api.friend.BlockService;
import com.pingpong.api.server.ChannelPermission;
import com.pingpong.api.server.DirectMessageAccess;
import java.util.Optional;
import org.springframework.stereotype.Service;

/** 참여자는 지난 대화를 항상 읽는다. 읽기 외의 행동은 두 사람이 서로 차단하지 않았을 때만 허용한다. */
@Service
class DmAccess implements DirectMessageAccess {
    private final DmRepository dms;
    private final BlockService blocks;

    DmAccess(DmRepository dms, BlockService blocks) {
        this.dms = dms;
        this.blocks = blocks;
    }

    @Override
    public Optional<String> peerIfAllowed(
            String userId, String channelId, ChannelPermission permission) {
        var peer = dms.directPeer(userId, channelId);
        return permission == ChannelPermission.READ
                ? peer
                : peer.filter(other -> blocks.canContact(userId, other));
    }
}
