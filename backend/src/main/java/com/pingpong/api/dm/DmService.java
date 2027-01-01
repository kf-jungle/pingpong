package com.pingpong.api.dm;

import com.pingpong.api.common.PageResponse;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.friend.BlockService;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class DmService {
    static final int MAX_MEMBERS = 10;
    static final int DEFAULT_PAGE_SIZE = 20;
    static final int MAX_PAGE_SIZE = 100;

    private final DmRepository dms;
    private final BlockService blocks;

    DmService(DmRepository dms, BlockService blocks) {
        this.dms = dms;
        this.blocks = blocks;
    }

    record Opened(DmResponse dm, boolean created) {}

    @Transactional
    Opened open(String actor, List<String> others) {
        if (others.isEmpty()
                || others.size() >= MAX_MEMBERS
                || others.contains(actor)
                || new HashSet<>(others).size() != others.size()) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        if (!dms.allExist(others)) {
            throw new ApiException(ErrorCode.USER_NOT_FOUND);
        }
        // 만드는 사람과의 차단만 본다. 나머지끼리의 차단까지 보면 남의 차단 관계가 드러난다.
        // 확인할 때마다 두 사람의 관계를 잠그므로 정렬해서 동시에 만드는 요청끼리 엇갈려 기다리지 않게 한다.
        for (var other : others.stream().sorted().toList()) {
            if (!blocks.canContact(actor, other)) {
                throw new ApiException(ErrorCode.CANNOT_MESSAGE);
            }
        }
        if (others.size() == 1) {
            // 위의 잠금 때문에 같은 두 사람의 요청은 한 번에 하나만 여기까지 온다.
            var existing = dms.findDirect(actor, others.getFirst());
            if (existing.isPresent()) {
                // 숨긴 대화를 직접 다시 열면 내 목록에도 다시 보인다.
                dms.show(actor, existing.get());
                return new Opened(response(actor, existing.get(), DmType.DIRECT), false);
            }
        }
        var type = others.size() == 1 ? DmType.DIRECT : DmType.GROUP;
        var members = new ArrayList<>(others);
        members.add(actor);
        return new Opened(response(actor, dms.create(type, members), type), true);
    }

    private DmResponse response(String actor, String channelId, DmType type) {
        return new DmResponse(
                channelId, type, dms.members(actor, List.of(channelId)).get(channelId), null);
    }

    PageResponse<DmResponse> list(String actor, @Nullable String before, @Nullable Integer limit) {
        int size = limit == null ? DEFAULT_PAGE_SIZE : limit;
        // 내 대화방이 아닌 값을 받으면 빈 목록으로 답해 끝난 것처럼 보이지 않게 거절한다.
        if (size < 1 || size > MAX_PAGE_SIZE || (before != null && !dms.isMember(actor, before))) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var page = dms.page(actor, before, size + 1);
        var rooms = page.subList(0, Math.min(size, page.size()));
        var members = dms.members(actor, rooms.stream().map(DmRepository.Room::channelId).toList());
        // 마지막 메시지는 메시지 저장(PP-41)이 들어온 뒤 채운다.
        var items =
                rooms.stream()
                        .map(room ->
                                new DmResponse(
                                        room.channelId(),
                                        room.type(),
                                        members.get(room.channelId()),
                                        null))
                        .toList();
        return new PageResponse<>(items, page.size() > size ? rooms.getLast().channelId() : null);
    }

    void hide(String actor, String channelId) {
        if (!dms.hide(actor, channelId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }
}
