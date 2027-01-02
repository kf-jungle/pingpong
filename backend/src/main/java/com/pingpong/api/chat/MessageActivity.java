package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.ServerRoleDelegations;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelAccess.ServerReader;
import com.pingpong.api.server.ChannelPermission;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
class MessageActivity {
    private static final Set<String> EMOJI = Set.of("👍", "👎", "❤️", "😂", "😢", "✅");
    private final MessageRepository messages;
    private final MessageActivityRepository activity;
    private final ChannelAccess access;
    private final ServerRoleDelegations roles;
    private final ApplicationEventPublisher events;

    MessageActivity(
            MessageRepository messages,
            MessageActivityRepository activity,
            ChannelAccess access,
            ServerRoleDelegations roles,
            ApplicationEventPublisher events) {
        this.messages = messages;
        this.activity = activity;
        this.access = access;
        this.roles = roles;
        this.events = events;
    }

    private static String normalize(String emoji) {
        if (emoji.equals("❤")) return "❤️";
        if (!EMOJI.contains(emoji)) throw new ApiException(ErrorCode.INVALID_REQUEST);
        return emoji;
    }

    private Optional<ServerReader> read(String user, String channel) {
        if (activity.server(channel).isPresent()) {
            messages.lockChannel(channel, user);
            return Optional.of(access.requireServerReader(user, channel));
        }
        messages.lockConversation(channel, user);
        access.require(user, channel, ChannelPermission.READ);
        return Optional.empty();
    }

    private Optional<ServerReader> requireChange(String user, String channel, boolean add) {
        var server = read(user, channel);
        if (server.map(ServerReader::timedOut).orElse(false))
            throw new ApiException(ErrorCode.FORBIDDEN);
        // 차단된 DM에서도 기존 반응 취소와 고정 해제는 허용한다.
        if (add && server.isEmpty()) access.require(user, channel, ChannelPermission.WRITE);
        return server;
    }

    private boolean canPin(String user, Optional<ServerReader> server) {
        return server.map(s -> s.owner() || roles.canPin(user, s.serverId())).orElse(true);
    }

    record Pins(List<MessageResponse> items, boolean canPin, boolean canUnpin, boolean canReact) {}

    Pins pins(String user, String channel) {
        var server = read(user, channel);
        boolean manage = !server.map(ServerReader::timedOut).orElse(false) && canPin(user, server);
        boolean canAdd =
                server.map(s -> !s.timedOut())
                        .orElseGet(() -> access.can(user, channel, ChannelPermission.WRITE));
        return new Pins(
                activity.decorate(user, messages.pins(channel)), manage && canAdd, manage, canAdd);
    }

    record People(List<MessageActivityRepository.Person> items, boolean more) {}

    People people(String user, String channel, String id, String emoji, long after, int size) {
        read(user, channel);
        if (size < 1 || size > 100 || after < 0) throw new ApiException(ErrorCode.INVALID_REQUEST);
        activity.target(channel, id, false);
        var people = activity.people(id, normalize(emoji), after, size + 1);
        return new People(people.subList(0, Math.min(people.size(), size)), people.size() > size);
    }

    void react(String user, String channel, String id, String input, boolean add) {
        requireChange(user, channel, add);
        String emoji = normalize(input);
        long version = activity.target(channel, id, true).version() + 1;
        if (!activity.react(user, id, emoji, add, version)) return;
        var counts = activity.counts(id);
        int count =
                counts.stream()
                        .filter(c -> c.emoji().equals(emoji))
                        .mapToInt(MessageActivityRepository.Count::count)
                        .sum();
        events.publishEvent(
                new MessageDelivery.Activity(
                        channel,
                        "reaction.updated",
                        user,
                        Map.of(
                                "channel_id",
                                channel,
                                "message_id",
                                id,
                                "emoji",
                                emoji,
                                "count",
                                count,
                                "counts",
                                counts,
                                "version",
                                version),
                        Map.of("mine", add)));
    }

    void pin(String user, String channel, String id, boolean add) {
        var server = requireChange(user, channel, add);
        if (!canPin(user, server)) throw new ApiException(ErrorCode.FORBIDDEN);
        // 서로 다른 글을 동시에 고정해도 채널당 10개를 넘지 않게 한도 확인 전에 직렬화한다.
        messages.lockHead(channel);
        if (!Set.of("TEXT", "ROOM_INVITE").contains(activity.target(channel, id, true).type()))
            throw new ApiException(ErrorCode.FORBIDDEN);
        var current = activity.current(id);
        if (current.isPresent() == add) return;
        String notice = add ? activity.pin(channel, id, user) : current.orElseThrow();
        if (!add) activity.release(notice);
        var item = messages.notice(channel, notice);
        events.publishEvent(
                new MessageDelivery.Activity(
                        channel,
                        "pin.updated",
                        user,
                        Map.of(
                                "channel_id",
                                channel,
                                "message_id",
                                id,
                                "pinned",
                                add,
                                "notice",
                                item),
                        Map.of()));
    }
}
