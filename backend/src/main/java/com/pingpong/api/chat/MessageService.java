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
    private final ChatMentions mentions;

    MessageService(
            ChatMentions mentions,
            MessageModeration moderation,
            ChannelAccess access,
            MessageRepository messages,
            ApplicationEventPublisher events,
            MessageActivityRepository activity) {
        this.mentions = mentions;
        this.activity = activity;
        this.moderation = moderation;
        this.access = access;
        this.messages = messages;
        this.events = events;
    }

    record Result(MessageResponse message, boolean created) {}

    private enum Kind {
        SERVER,
        DIRECT,
        GROUP
    }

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
            String thread,
            boolean includeThreads) {
        var kind = lockConversation(user, channel);
        int size = limit == null ? 50 : limit;
        boolean forward = after != null;
        if (thread != null) messages.checkParent(channel, thread, null, true);
        if (size < 1 || size > 100 || (forward && before != null) || (!forward && through != null))
            throw invalid();
        long head = messages.head(channel);
        long lower = forward ? position(after) : 0;
        long upper = through == null ? head : position(through);
        if (before != null) upper = position(before) - 1;
        if (upper > head || lower > upper) throw invalid();
        var rows = messages.page(channel, lower, upper, forward, size + 1, thread, includeThreads);
        String more = rows.size() > size ? rows.get(size - 1).channelSeq() : null;
        // 차단은 1:1에만 적용한다. 서버 채널의 쓰기 권한은 알림 설정 응답으로 준다.
        Boolean canWrite = null;
        if (kind == Kind.DIRECT) canWrite = access.deliveryPeer(user, channel).isPresent();
        else if (kind == Kind.GROUP) canWrite = true;
        return new MessagePage(
                activity.decorate(user, rows.subList(0, Math.min(size, rows.size()))),
                forward ? null : more,
                forward ? more : null,
                Long.toString(upper),
                canWrite);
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
            if (!messages.lockGroup(channel, user)) messages.lockChannel(channel, user);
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
                || (Boolean.TRUE.equals(request.shareToChannel()) && request.threadRootId() == null)
                || (request.fileIds() != null && !request.fileIds().isEmpty())) throw invalid();
        messages.lockHead(channel);
        var existing = messages.find(channel, user, id);
        if (existing.isPresent()) {
            var previous = existing.get().message();
            if (previous.messageType() != null
                    || !previous.text().equals(body)
                    || !java.util.Objects.equals(previous.replyToId(), request.replyToId())
                    || !java.util.Objects.equals(previous.threadRootId(), request.threadRootId())
                    || (previous.shared() && !previous.sharedLater())
                            != Boolean.TRUE.equals(request.shareToChannel())) throw invalid();
            return new Result(previous, false);
        }
        if (request.threadRootId() != null)
            messages.checkParent(channel, request.threadRootId(), null, true);
        if (request.replyToId() != null)
            messages.checkParent(channel, request.replyToId(), request.threadRootId(), false);
        var audience = mentions.audience(user, channel, body);
        var saved = messages.link(messages.insert(channel, user, id, body, null), request);
        mentions.save(saved.message().messageId(), audience);
        events.publishEvent(new MessageDelivery.Committed(saved, recipient, audience));
        return new Result(saved.message(), true);
    }

    @Transactional
    public MessageResponse share(String user, String channel, String id) {
        lockConversation(user, channel);
        access.require(user, channel, ChannelPermission.WRITE);
        messages.lockHead(channel);
        var existing = messages.lockText(channel, id);
        if (!existing.author().userId().equals(user)) throw new ApiException(ErrorCode.FORBIDDEN);
        if (existing.threadRootId() == null) throw invalid();
        if (existing.shared()) return existing;
        messages.share(channel, id);
        var updated = messages.lockText(channel, id);
        events.publishEvent(
                new MessageDelivery.Activity(
                        channel,
                        "thread.shared",
                        user,
                        java.util.Map.of("channel_id", channel, "message", updated),
                        java.util.Map.of()));
        return updated;
    }

    private Kind lockConversation(String user, String channel) {
        var kind = Kind.SERVER;
        if (messages.lockDirect(channel)) kind = Kind.DIRECT;
        else if (messages.lockGroup(channel, user)) kind = Kind.GROUP;
        else messages.lockChannel(channel, user);
        access.require(user, channel, ChannelPermission.READ);
        return kind;
    }

    @Transactional
    public MessageResponse edit(String user, String channel, String id, String text) {
        var kind = lockConversation(user, channel);
        access.require(user, channel, ChannelPermission.WRITE);
        if (text == null || text.isBlank() || text.length() > 4000 || text.indexOf(0) >= 0)
            throw invalid();
        var existing = messages.lockText(channel, id);
        if (!existing.author().userId().equals(user)) throw new ApiException(ErrorCode.FORBIDDEN);
        if (existing.text().equals(text)) return existing;
        var audience = mentions.audience(user, channel, text);
        var updated = messages.edit(channel, id, text);
        mentions.save(id, audience);
        events.publishEvent(
                new MessageDelivery.Change(channel, id, user, kind == Kind.DIRECT, updated));
        return updated;
    }

    @Transactional
    public void delete(String user, String channel, String id) {
        var kind = lockConversation(user, channel);
        var existing = messages.lockText(channel, id);
        String author = existing.author().userId();
        boolean inServer = kind == Kind.SERVER;
        // 1:1과 그룹에는 남의 글을 지울 수 있는 관리자가 없다.
        if (!author.equals(user) && !(inServer && moderation.canDelete(user, channel, author)))
            throw new ApiException(ErrorCode.FORBIDDEN);
        messages.delete(existing, user, inServer);
        events.publishEvent(
                new MessageDelivery.Change(channel, id, user, kind == Kind.DIRECT, null));
    }
}
