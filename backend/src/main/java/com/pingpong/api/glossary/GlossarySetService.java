package com.pingpong.api.glossary;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.glossary.GlossarySetsResponse.GlossarySetResponse;
import com.pingpong.api.member.ServerAccess;
import com.pingpong.api.room.RoomParticipation;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** 방 용어를 저장해 두고 다른 방에서 불러온다. 불러온 용어는 복사한 것이라 원본을 고치거나 지워도 방은 그대로다. */
@Service
class GlossarySetService {
    private static final int MAX_NAME_LENGTH = 40;

    private final GlossarySets sets;
    private final RoomTermService roomTerms;
    private final RoomParticipation participation;
    private final ServerAccess access;

    GlossarySetService(
            GlossarySets sets,
            RoomTermService roomTerms,
            RoomParticipation participation,
            ServerAccess access) {
        this.sets = sets;
        this.roomTerms = roomTerms;
        this.participation = participation;
        this.access = access;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    GlossarySetsResponse list(String userId) {
        return new GlossarySetsResponse(
                sets.findReadable(userId), sets.findWritableServers(userId));
    }

    /** 볼 수 있는 사람은 목록과 같다. 저장하거나 지우는 권한은 필요하지 않다. */
    @Transactional(readOnly = true)
    GlossarySetTermsResponse terms(String userId, String setId) {
        return new GlossarySetTermsResponse(
                readTerms(userId, setId).stream().map(RoomTermService::toSetTerm).toList());
    }

    /** 지금 방에서 보이는 용어만 담는다. 숨긴 다른 게임의 용어까지 담으면 화면에서 본 것과 달라진다. */
    @Transactional
    GlossarySetResponse create(String userId, CreateGlossarySetRequest request) {
        if (Names.invalid(request.name(), MAX_NAME_LENGTH)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        requireInRoom(request.roomId(), userId);
        var serverId = request.serverId();
        if (serverId != null) {
            access.holdPermissions(serverId);
            access.requireManageGlossary(userId, serverId);
        }
        var terms = roomTerms.visibleEntries(request.roomId(), request.game());
        // 서버 권한을 기다리는 동안 방에서 나갔으면, 나간 뒤에 등록된 용어까지 읽었을 수 있다.
        requireInRoom(request.roomId(), userId);
        if (terms.isEmpty()) throw new ApiException(ErrorCode.INVALID_REQUEST);

        var setId = sets.insert(userId, serverId, Names.trim(request.name()), terms);
        return sets.findReadable(userId, setId).orElseThrow();
    }

    /** 볼 수 없는 용어집은 없는 것으로 답한다. */
    @Transactional
    void delete(String userId, String setId) {
        var set = findReadable(userId, setId);
        if (set.server() != null) {
            access.holdPermissions(set.server().serverId());
            access.requireManageGlossary(userId, set.server().serverId());
        }
        sets.delete(setId);
    }

    /** 방 토큰의 주인이 회원이면 그 회원이 볼 수 있는 용어집을 불러온다. 게스트가 볼 수 있는 용어집은 없다. */
    @Transactional
    LoadGlossarySetResponse load(RoomParticipant me, String setId, String token) {
        var userId =
                participation
                        .findMemberId(me.roomId(), me.participantId())
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        return roomTerms.addAll(me, readTerms(userId, setId), token);
    }

    private List<TermEntry> readTerms(String userId, String setId) {
        findReadable(userId, setId);
        var terms = sets.findTerms(setId);
        // 빈 용어집은 저장할 수 없다. 확인한 뒤 다른 사람이 지운 것이다.
        if (terms.isEmpty()) throw new ApiException(ErrorCode.NOT_FOUND);
        return terms;
    }

    private void requireInRoom(String roomId, String userId) {
        if (!participation.isActiveMember(roomId, userId)) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    private GlossarySetResponse findReadable(String userId, String setId) {
        return sets.findReadable(userId, setId)
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }
}
