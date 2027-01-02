package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.file.FileResponse;
import com.pingpong.api.member.MessageModeration;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class MessageService {
    private final ChannelAccess access;
    private final ChatAttachments attachments;
    private final MessageRepository messages;
    private final ApplicationEventPublisher events;

    private final MessageModeration moderation;

    MessageService(
            MessageModeration moderation,
            ChatAttachments attachments,
            ChannelAccess access,
            MessageRepository messages,
            ApplicationEventPublisher events) {
        this.attachments = attachments;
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
            String thread) {
        var kind = lockConversation(user, channel);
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
        // 차단은 1:1에만 적용한다. 서버 채널의 쓰기 권한은 알림 설정 응답으로 준다.
        Boolean canWrite = null;
        if (kind == Kind.DIRECT) canWrite = access.deliveryPeer(user, channel).isPresent();
        else if (kind == Kind.GROUP) canWrite = true;
        return new MessagePage(
                rows.subList(0, Math.min(size, rows.size())),
                forward ? null : more,
                forward ? more : null,
                Long.toString(upper),
                canWrite);
    }

    @Transactional
    public Result send(String user, String channel, SendMessageRequest request) {
        if (request.clientMessageId() != null && request.clientMessageId().startsWith("schedule:"))
            throw invalid();
        return sendAuthorized(user, channel, request, requireWriter(user, channel));
    }

    @Transactional
    public void sendScheduled(String user, ScheduledMessageController.Reservation item) {
        var request =
                new SendMessageRequest(
                        "schedule:" + item.scheduledId(),
                        item.text(),
                        null,
                        null,
                        item.fileIds(),
                        null,
                        null);
        sendAuthorized(user, item.channelId(), request, requireWriter(user, item.channelId()));
    }

    String requireWriter(String user, String channel) {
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
        return recipient;
    }

    private Result sendAuthorized(
            String user, String channel, SendMessageRequest request, String recipient) {
        var ids = request.fileIds() == null ? List.<String>of() : request.fileIds();
        String id = request.clientMessageId();
        String body = request.text() == null ? "" : request.text();
        if (id == null
                || id.isBlank()
                || id.length() > 128
                || id.indexOf(0) >= 0
                || (body.isBlank() && ids.isEmpty())
                || body.length() > 4000
                || body.indexOf(0) >= 0
                || request.threadRootId() != null
                || request.replyToId() != null) throw invalid();
        messages.lockHead(channel);
        var existing = messages.find(channel, user, id);
        if (existing.isPresent()) {
            var previous = existing.get().message();
            if (previous.messageType() != null
                    || !previous.text().equals(body)
                    || !previous.files().stream().map(FileResponse::fileId).toList().equals(ids))
                throw invalid();
            return new Result(previous, false);
        }
        var files = attachments.verify(user, channel, ids);
        var saved = messages.insertText(channel, user, id, body, files);
        events.publishEvent(new MessageDelivery.Committed(saved, recipient));
        return new Result(saved.message(), true);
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
        var updated = messages.edit(channel, id, text);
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
