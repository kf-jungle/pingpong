package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** R104에서 친구와 초대 권한을 확인하고 초대 정보를 발급한 뒤 같은 트랜잭션에서 호출한다. */
@Service
public class RoomInviteMessages {
    // DM 기록을 읽는 웹의 경로 ID 형식과 일치해야 한다.
    private static final Pattern PATH_ID = Pattern.compile("(?U)(?!\\.{1,2}$)[^\\s/\\\\]+");
    private final MessageRepository messages;
    private final ChannelAccess access;
    private final ApplicationEventPublisher events;

    RoomInviteMessages(
            MessageRepository messages, ChannelAccess access, ApplicationEventPublisher events) {
        this.messages = messages;
        this.access = access;
        this.events = events;
    }

    public record Command(
            String channelId,
            String senderId,
            UUID requestId,
            String inviteId,
            String roomId,
            String roomName) {}

    public record Result(MessageResponse message, boolean created) {}

    @Transactional
    public Result send(Command command) {
        if (command == null
                || command.requestId() == null
                || invalidId(command.channelId())
                || invalidId(command.senderId())
                || invalidId(command.inviteId())
                || invalidId(command.roomId())
                || invalid(command.roomName())) throw new ApiException(ErrorCode.INVALID_REQUEST);

        String channel = command.channelId();
        String sender = command.senderId();
        String client = command.requestId().toString();
        if (!messages.lockDirect(channel)) throw new ApiException(ErrorCode.CANNOT_MESSAGE);
        String peer =
                access.directPeer(sender, channel, ChannelPermission.WRITE)
                        .orElseThrow(() -> new ApiException(ErrorCode.CANNOT_MESSAGE));
        if (access.directPeer(peer, channel, ChannelPermission.READ)
                .filter(sender::equals)
                .isEmpty()) throw new ApiException(ErrorCode.CANNOT_MESSAGE);

        messages.lockHead(channel);
        var invite =
                new MessageResponse.RoomInvite(
                        command.inviteId(), command.roomId(), command.roomName(), "ACTIVE");
        var existing = messages.find(channel, sender, client);
        if (existing.isPresent()) {
            var original = existing.get().message();
            if (!invite.equals(original.roomInvite()))
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            return new Result(original, false);
        }
        var saved = messages.insert(channel, sender, client, "파티에 초대했어요.", invite);
        events.publishEvent(new MessageDelivery.Committed(saved, peer));
        return new Result(saved.message(), true);
    }

    private static boolean invalidId(String value) {
        return invalid(value) || !PATH_ID.matcher(value).matches();
    }

    private static boolean invalid(String value) {
        return value == null || value.isBlank() || value.indexOf(0) >= 0;
    }
}
