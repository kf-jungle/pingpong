package com.pingpong.api.dm;

import com.pingpong.api.notification.PersonalSocket;
import java.util.Collection;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 그룹의 이름이나 참여자가 바뀌면 열어 둔 화면에 알린다.
 *
 * <p>바뀐 내용은 싣지 않는다. 화면이 다시 조회해야 그때의 권한으로 읽는다.
 */
@Component
class DmUpdates {
    record Updated(String channelId, Collection<String> userIds) {}

    private final PersonalSocket socket;

    DmUpdates(PersonalSocket socket) {
        this.socket = socket;
    }

    // 느린 기기가 요청을 붙잡지 않게 응답과 따로 보낸다. 놓친 화면은 다음 조회에서 맞춰진다.
    @TransactionalEventListener
    void committed(Updated event) {
        Thread.startVirtualThread(() ->
                event.userIds().forEach(user -> socket.deliverDmUpdated(user, event.channelId())));
    }
}
