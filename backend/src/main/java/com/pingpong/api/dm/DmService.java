package com.pingpong.api.dm;

import com.pingpong.api.chat.LastMessages;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.PageResponse;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.friend.BlockService;
import com.pingpong.api.room.RoomLimits;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
class DmService {
    static final int MAX_MEMBERS = 10;
    static final int DEFAULT_PAGE_SIZE = 20;
    static final int MAX_PAGE_SIZE = 100;

    private final DmRepository dms;
    private final BlockService blocks;
    private final LastMessages lastMessages;
    private final ApplicationEventPublisher events;

    DmService(
            DmRepository dms,
            BlockService blocks,
            LastMessages lastMessages,
            ApplicationEventPublisher events) {
        this.dms = dms;
        this.blocks = blocks;
        this.lastMessages = lastMessages;
        this.events = events;
    }

    record Opened(DmResponse dm, boolean created) {}

    @Transactional
    Opened open(String actor, List<String> others, @Nullable String name) {
        requireOthers(actor, others);
        var type = others.size() == 1 ? DmType.DIRECT : DmType.GROUP;
        var groupName = groupName(name);
        if (others.size() >= MAX_MEMBERS || (type == DmType.DIRECT && groupName != null)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        requireContact(actor, others);
        if (type == DmType.DIRECT) {
            // 위의 잠금 때문에 같은 두 사람의 요청은 한 번에 하나만 여기까지 온다.
            var existing = dms.findDirect(actor, others.getFirst());
            if (existing.isPresent()) {
                // 숨긴 대화를 직접 다시 열면 내 목록에도 다시 보인다.
                dms.show(actor, existing.get());
                return new Opened(get(actor, existing.get()), false);
            }
        }
        return new Opened(get(actor, dms.create(type, groupName, actor, others)), true);
    }

    // 조회하는 사이 대화방이 지워져도 참여자나 마지막 글이 빠진 응답을 만들지 않게 한 시점의 값만 읽는다.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    DmResponse get(String actor, String channelId) {
        var room =
                dms.find(actor, channelId).orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        return responses(actor, List.of(room)).getFirst();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    PageResponse<DmResponse> list(String actor, @Nullable String before, @Nullable Integer limit) {
        int size = limit == null ? DEFAULT_PAGE_SIZE : limit;
        // 내 대화방이 아닌 값을 받으면 빈 목록으로 답해 끝난 것처럼 보이지 않게 거절한다.
        if (size < 1 || size > MAX_PAGE_SIZE || (before != null && !dms.isMember(actor, before))) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var page = dms.page(actor, before, size + 1);
        var rooms = page.subList(0, Math.min(size, page.size()));
        return new PageResponse<>(
                responses(actor, rooms), page.size() > size ? rooms.getLast().channelId() : null);
    }

    void hide(String actor, String channelId) {
        if (!dms.hide(actor, channelId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    @Transactional
    DmResponse rename(String actor, String channelId, @Nullable String name) {
        var groupName = groupName(name);
        lockGroup(actor, channelId);
        dms.rename(channelId, groupName);
        events.publishEvent(new DmUpdates.Updated(channelId, dms.memberIds(channelId)));
        return get(actor, channelId);
    }

    @Transactional
    DmResponse addMembers(String actor, String channelId, List<String> others) {
        requireOthers(actor, others);
        lockGroup(actor, channelId);
        var members = dms.memberIds(channelId);
        // 응답을 못 받아 다시 보낸 요청도 같은 결과가 되게 이미 있는 사람은 건너뛴다.
        var added = others.stream().filter(other -> !members.contains(other)).toList();
        if (members.size() + added.size() > MAX_MEMBERS) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        if (!added.isEmpty()) {
            requireContact(actor, added);
            dms.addMembers(channelId, added);
            events.publishEvent(new DmUpdates.Updated(channelId, dms.memberIds(channelId)));
        }
        return get(actor, channelId);
    }

    @Transactional
    void leave(String actor, String channelId) {
        lockGroup(actor, channelId);
        dms.leave(actor, channelId);
        var notified = new ArrayList<>(dms.memberIds(channelId));
        if (notified.isEmpty()) {
            // 아무도 읽을 수 없는 글을 계속 갖고 있지 않는다.
            dms.delete(channelId);
        }
        // 나간 사람이 다른 기기에 열어 둔 화면도 닫아야 한다.
        notified.add(actor);
        events.publishEvent(new DmUpdates.Updated(channelId, notified));
    }

    private void lockGroup(String actor, String channelId) {
        // 1:1에서는 파티 초대가 참여자를 먼저 잠근다. 여기서 대화방부터 잠그면 서로 기다리므로 잠그기 전에 거른다.
        var room =
                dms.find(actor, channelId).orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        if (room.type() != DmType.GROUP) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        // 잠금을 기다리는 사이 나갔을 수 있어 참여자인지 다시 확인한다.
        if (!dms.lock(actor, channelId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    private static void requireOthers(String actor, List<String> others) {
        if (others.isEmpty()
                || others.contains(actor)
                || new HashSet<>(others).size() != others.size()) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
    }

    /** 부른 사람과의 차단만 본다. 나머지끼리의 차단까지 보면 남의 차단 관계가 드러난다. */
    private void requireContact(String actor, List<String> others) {
        if (!dms.allExist(others)) {
            throw new ApiException(ErrorCode.USER_NOT_FOUND);
        }
        // 확인할 때마다 두 사람의 관계를 잠그므로 정렬해서 동시에 온 요청끼리 엇갈려 기다리지 않게 한다.
        for (var other : others.stream().sorted().toList()) {
            if (!blocks.canContact(actor, other)) {
                throw new ApiException(ErrorCode.CANNOT_MESSAGE);
            }
        }
    }

    private static @Nullable String groupName(@Nullable String name) {
        if (name == null) {
            return null;
        }
        if (Names.invalid(name, RoomLimits.MAX_NAME_LENGTH)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        return Names.trim(name);
    }

    private List<DmResponse> responses(String actor, List<DmRepository.Room> rooms) {
        var ids = rooms.stream().map(DmRepository.Room::channelId).toList();
        var members = dms.members(actor, ids);
        var last = lastMessages.find(actor, ids);
        return rooms.stream()
                .map(room ->
                        new DmResponse(
                                room.channelId(),
                                room.type(),
                                room.name(),
                                members.get(room.channelId()),
                                last.get(room.channelId())))
                .toList();
    }
}
