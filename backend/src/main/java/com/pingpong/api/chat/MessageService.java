package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.member.MessageModeration;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class MessageService {
    private final ChannelAccess access;
    private final MessageRepository messages;
    private final MessageActivityRepository activity;
    private final ApplicationEventPublisher events;

    private final MessageModeration moderation;

    MessageService(
            MessageModeration moderation,
            ChannelAccess access,
            MessageRepository messages,
            ApplicationEventPublisher events,
            MessageActivityRepository activity) {
        this.activity = activity;
        this.moderation = moderation;
        this.access = access;
        this.messages = messages;
        this.events = events;
    }

    record Result(MessageResponse message, boolean created) {}

    private static ApiException invalid() {
        return new ApiException(ErrorCode.INVALID_REQUEST);
    }

    private static long position(String cursor) {
        if (!cursor.matches("0|[1-9][0-9]{0,18}")) throw invalid();
        try {
            return Long.parseLong(cursor);
        } catch (NumberFormatException e) {
            throw invalid();
        }
    }

    @Transactional
    public MessagePage list(
            String user,
            String channel,
            String before,
            String after,
            String through,
            Integer limit,
            String thread) {
        boolean direct = messages.lockDirect(channel);
        if (!direct && messages.group(channel)) messages.lockConversation(channel, user);
        else if (!direct) messages.lockChannel(channel, user);
        access.require(user, channel, ChannelPermission.READ);
        int size = limit == null ? 50 : limit;
        boolean forward = after != null;
        if (thread != null
                || size < 1
                || size > 100
                || (forward && before != null)
                || (!forward && through != null)) throw invalid();
        long head = messages.head(channel);
        long lower = forward ? position(after) : 0;
        long upper = through == null ? head : position(through);
        if (before != null) upper = position(before) - 1;
        if (upper > head || lower > upper) throw invalid();
        var rows = messages.page(channel, lower, upper, forward, size + 1);
        String more = rows.size() > size ? rows.get(size - 1).channelSeq() : null;
        return new MessagePage(
                activity.decorate(user, rows.subList(0, Math.min(size, rows.size()))),
                forward ? null : more,
                forward ? more : null,
                Long.toString(upper),
                direct ? access.deliveryPeer(user, channel).isPresent() : null);
    }

    @Transactional
    public Result send(String user, String channel, SendMessageRequest request) {
        String recipient = null;
        if (messages.lockDirect(channel)) {
            // 비참여자에게는 없는 채널과 같은 오류를 돌려준다.
            access.require(user, channel, ChannelPermission.READ);
            recipient =
                    access.deliveryPeer(user, channel)
                            .orElseThrow(() -> new ApiException(ErrorCode.CANNOT_MESSAGE));
        } else {
            messages.lockChannel(channel, user);
            access.require(user, channel, ChannelPermission.WRITE);
        }
        String id = request.clientMessageId();
        String body = request.text();
        if (id == null
                || id.isBlank()
                || id.length() > 128
                || id.indexOf(0) >= 0
                || body == null
                || body.isBlank()
                || body.length() > 4000
                || body.indexOf(0) >= 0
                || request.threadRootId() != null
                || request.replyToId() != null
                || (request.fileIds() != null && !request.fileIds().isEmpty())) throw invalid();
        messages.lockHead(channel);
        var existing = messages.find(channel, user, id);
        if (existing.isPresent()) {
            var previous = existing.get().message();
            if (previous.messageType() != null || !previous.text().equals(body)) throw invalid();
            return new Result(previous, false);
        }
        var saved = messages.insert(channel, user, id, body, null);
        events.publishEvent(new MessageDelivery.Committed(saved, recipient));
        return new Result(saved.message(), true);
    }

    private boolean lockConversation(String user, String channel) {
        boolean direct = messages.lockDirect(channel);
        if (!direct) messages.lockChannel(channel, user);
        access.require(user, channel, ChannelPermission.READ);
        return direct;
    }

    @Transactional
    public MessageResponse edit(String user, String channel, String id, String text) {
        boolean direct = lockConversation(user, channel);
        access.require(user, channel, ChannelPermission.WRITE);
        if (text == null || text.isBlank() || text.length() > 4000 || text.indexOf(0) >= 0)
            throw invalid();
        var existing = messages.lockText(channel, id);
        if (!existing.author().userId().equals(user)) throw new ApiException(ErrorCode.FORBIDDEN);
        if (existing.text().equals(text)) return existing;
        var updated = messages.edit(channel, id, text);
        events.publishEvent(new MessageDelivery.Change(channel, id, user, direct, updated));
        return updated;
    }

    @Transactional
    public void delete(String user, String channel, String id) {
        boolean direct = lockConversation(user, channel);
        var existing = messages.lockText(channel, id);
        String author = existing.author().userId();
        if (!author.equals(user) && (direct || !moderation.canDelete(user, channel, author)))
            throw new ApiException(ErrorCode.FORBIDDEN);
        messages.delete(existing, user, direct);
        events.publishEvent(new MessageDelivery.Change(channel, id, user, direct, null));
    }
}
