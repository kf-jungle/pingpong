package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.call.InterpretationStatus;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.consent.ConsentHistory;
import com.pingpong.api.room.RoomRepository.Member;
import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
class PartyRoomService {
    // 게임 목록 API가 연결되기 전까지 방 생성 화면에서 고를 수 있는 게임만 받는다.
    private static final Map<String, Set<String>> GAME_MAPS =
            Map.of(
                    "pubg",
                    Set.of("erangel"),
                    "overwatch2",
                    Set.of(),
                    "valorant",
                    Set.of(),
                    "lol",
                    Set.of(),
                    "lostark",
                    Set.of(),
                    "minecraft",
                    Set.of());
    static final String NOTICE_VERSION = "room-entry-v1";
    private static final int MIN_CAPACITY = 2;
    private static final int MAX_CAPACITY = 10;
    private static final int CODE_ATTEMPTS = 16;
    private final SecureRandom random = new SecureRandom();
    private final RoomRepository rooms;
    private final RoomParticipation participation;
    private final RoomTokenService tokens;
    private final RoomStateService state;
    private final ConsentHistory history;

    PartyRoomService(
            RoomRepository rooms,
            RoomParticipation participation,
            RoomTokenService tokens,
            RoomStateService state,
            ConsentHistory history) {
        this.rooms = rooms;
        this.participation = participation;
        this.tokens = tokens;
        this.state = state;
        this.history = history;
    }

    @Transactional
    public CreateRoomResponse create(
            CreateRoomRequest request, Supplier<CurrentUser> identify, String inviteBase) {
        var maps = GAME_MAPS.get(request.game());
        if (invalidName(request.name())
                || request.capacity() < MIN_CAPACITY
                || request.capacity() > MAX_CAPACITY
                || maps == null
                || (request.map() != null && !maps.contains(request.map()))) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var entry =
                new JoinRoomRequest(
                        request.speakLang(),
                        request.listenLang(),
                        request.consents(),
                        request.voiceSampleId());
        validateEntry(request.nickname(), entry);
        var notice = new EntryNotice(request.noticeVersion(), request.termsAccepted());
        var key = EntryRequest.of(request.requestId(), "create", request);
        var previous = rooms.previousEntry(key);
        var user = identify.get();
        if (previous.isPresent()) {
            var host = previous.get();
            rooms.room(host.roomId(), true)
                    .orElseThrow(() -> new ApiException(ErrorCode.INVITE_EXPIRED));
            rooms.lockActiveOwner(host, user, true);
            var link =
                    rooms.activeCode(host.roomId(), true)
                            .orElseThrow(() -> new ApiException(ErrorCode.INVITE_EXPIRED));
            var issued = tokens.issueTokens(host.roomId(), host.participantId());
            return new CreateRoomResponse(
                    host.roomId(),
                    host.participantId(),
                    issued.roomToken(),
                    issued.livekitToken(),
                    inviteBase + link);
        }
        requireNoActiveRoom(user);
        String roomId = "r_" + UUID.randomUUID();
        rooms.createRoom(roomId, request);
        String link = UUID.randomUUID().toString().replace("-", "");
        if (!rooms.insertInvite(roomId, link, true)) {
            throw new ApiException(ErrorCode.INTERNAL_ERROR);
        }
        state.onRoomCreated(roomId, request.game(), request.map());
        var response = enter(roomId, user, request.nickname(), entry, notice, 1, true, key);
        return new CreateRoomResponse(
                roomId,
                response.participantId(),
                response.roomToken(),
                response.livekitToken(),
                inviteBase + link);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RoomSummaryResponse preview(String code) {
        var roomId = rooms.resolveInvite(code);
        var room =
                rooms.room(roomId, false)
                        .orElseThrow(() -> new ApiException(ErrorCode.INVITE_EXPIRED));
        var members = activeMembers(roomId);
        return new RoomSummaryResponse(
                room.name(),
                room.game(),
                room.map(),
                members.size(),
                room.capacity(),
                members.stream().map(m -> m.profile().speakLang()).distinct().toList());
    }

    @Transactional
    public JoinRoomResponse join(
            String code, JoinByInviteRequest request, Supplier<CurrentUser> identify) {
        var entry =
                new JoinRoomRequest(
                        request.speakLang(),
                        request.listenLang(),
                        request.consents(),
                        request.voiceSampleId());
        validateEntry(request.nickname(), entry);
        var notice = new EntryNotice(request.noticeVersion(), request.termsAccepted());
        var key = EntryRequest.of(request.requestId(), "join/" + code, request);
        var previous = rooms.previousEntry(key);
        var roomId = rooms.resolveInvite(code);
        // 같은 방의 코드 재발급·입장을 직렬화한다. 잠금을 기다리는 동안 코드가 바뀌었을 수도 있다.
        var room =
                rooms.room(roomId, true)
                        .orElseThrow(() -> new ApiException(ErrorCode.INVITE_EXPIRED));
        rooms.resolveInvite(code);
        var members = activeMembers(roomId);
        if (previous.isPresent()) {
            var participant = previous.get();
            if (!roomId.equals(participant.roomId()))
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            rooms.lockActiveOwner(participant, identify.get(), false);
            var issued = tokens.issueTokens(roomId, participant.participantId());
            return new JoinRoomResponse(
                    roomId, participant.participantId(), issued.roomToken(), issued.livekitToken());
        }
        if (members.size() >= room.capacity()) {
            throw new ApiException(ErrorCode.ROOM_FULL);
        }
        var user = identify.get();
        requireNoActiveRoom(user);
        // 참여자는 번호순이다. 중간에 비어 있는 가장 작은 번호부터 다시 쓴다.
        int number = 1;
        for (var member : members) {
            if (member.profile().number() != number) break;
            number++;
        }
        return enter(roomId, user, request.nickname(), entry, notice, number, false, key);
    }

    private void requireNoActiveRoom(CurrentUser user) {
        rooms.lockEntry(user);
        // 잠금을 기다리는 동안 커밋된 참여 기록까지 보도록 별도 쿼리로 읽는다.
        if (!rooms.activeParticipations(user).isEmpty()) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
    }

    private List<Member> activeMembers(String roomId) {
        var members = rooms.activeMembers(roomId);
        if (members.isEmpty()) {
            throw new ApiException(ErrorCode.INVITE_EXPIRED);
        }
        return members;
    }

    private static boolean invalidName(String value) {
        return value.isBlank() || value.indexOf('\0') >= 0;
    }

    private static void validateEntry(String nickname, JoinRoomRequest entry) {
        if (invalidName(nickname)) throw new ApiException(ErrorCode.INVALID_REQUEST);
        entry.consents().requireAiProcessing();
        // 샘플 소유권과 업로드 완료를 확인할 수 있을 때까지 기본 음성만 허용한다.
        if (entry.voiceSampleId() != null) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
    }

    private record EntryNotice(@Nullable String version, @Nullable Boolean termsAccepted) {
        EntryNotice {
            if (version != null && !NOTICE_VERSION.equals(version)) {
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            }
            if (Boolean.FALSE.equals(termsAccepted)) {
                throw new ApiException(ErrorCode.CONSENT_REQUIRED);
            }
        }
    }

    private JoinRoomResponse enter(
            String roomId,
            CurrentUser user,
            String nickname,
            JoinRoomRequest entry,
            EntryNotice notice,
            int number,
            boolean host,
            @Nullable EntryRequest key) {
        String participantId = "p_" + UUID.randomUUID();
        rooms.addMember(roomId, participantId, number, host, user, nickname, entry);
        history.recordRoomEntry(
                new RoomParticipant(roomId, participantId),
                entry.consents(),
                user.type() == CurrentUser.Type.GUEST,
                notice.version(),
                notice.termsAccepted());
        rooms.saveEntry(key, participantId);
        state.onParticipantJoined(roomId, participantId);
        // 토큰이 Redis에 기록된 뒤 LiveKit 서명 또는 DB 커밋에 실패할 수 있다.
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status != STATUS_COMMITTED) tokens.revoke(roomId, participantId);
                    }
                });
        var issued = tokens.issueTokens(roomId, participantId);
        return new JoinRoomResponse(
                roomId, participantId, issued.roomToken(), issued.livekitToken());
    }

    @Transactional
    public IssueInviteCodeResponse issueCode(RoomParticipant caller) {
        String roomId = caller.roomId();
        rooms.room(roomId, true).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!participation.isActive(roomId, caller.participantId())
                || !rooms.isHost(roomId, caller.participantId())) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        rooms.revokeNumber(roomId);
        for (int i = 0; i < CODE_ATTEMPTS; i++) {
            String code = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
            if (rooms.insertInvite(roomId, code, false)) return new IssueInviteCodeResponse(code);
        }
        // 충돌이 계속되면 기존 코드의 만료도 함께 되돌린다.
        throw new ApiException(ErrorCode.INTERNAL_ERROR);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RoomDetailResponse detail(RoomParticipant caller, String inviteBase) {
        var roomId = caller.roomId();
        var room =
                rooms.room(roomId, false).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var members = rooms.activeMembers(roomId);
        var me = member(caller, members);
        var hostId =
                members.stream()
                        .filter(Member::host)
                        .map(m -> m.profile().participantId())
                        .findFirst()
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var permissions = new RoomPermissions(PermissionScope.HOST, PermissionScope.ALL);
        var response =
                new RoomResponse(
                        room.name(),
                        room.game(),
                        room.map(),
                        room.capacity(),
                        room.visibility(),
                        permissions,
                        hostId);
        RoomInvite invite =
                me.host()
                        ? new RoomInvite(
                                inviteBase + rooms.activeCode(roomId, true).orElseThrow(),
                                rooms.activeCode(roomId, false).orElse(null))
                        : null;
        return new RoomDetailResponse(
                response,
                caller.participantId(),
                invite,
                members.stream().map(Member::profile).toList(),
                me.settings(),
                InterpretationStatus.ok(),
                null);
    }

    private static Member member(RoomParticipant caller, List<Member> members) {
        return members.stream()
                .filter(m -> m.profile().participantId().equals(caller.participantId()))
                .findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }
}
