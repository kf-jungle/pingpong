package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.auth.RoomTokens;
import com.pingpong.api.call.CallConnectionService;
import com.pingpong.api.call.InterpretationStatuses;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.consent.ConsentHistory;
import com.pingpong.api.profile.MemberAccounts;
import com.pingpong.api.room.RoomRepository.Member;
import com.pingpong.api.voice.VoiceNotifications;
import com.pingpong.api.websocket.ParticipantLeaveReason;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
class PartyRoomService {
    private static final Logger log = LoggerFactory.getLogger(PartyRoomService.class);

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
    private static final int MAX_ROOM_NAME_LENGTH = 26;
    private static final int MIN_CAPACITY = 2;
    private static final int MAX_CAPACITY = 10;
    private static final int CODE_ATTEMPTS = 16;
    private final SecureRandom random = new SecureRandom();
    private final RoomRepository rooms;
    private final RoomParticipation participation;
    private final RoomTokenService tokens;
    private final RoomStateService state;
    private final ConsentHistory history;
    private final RoomEventPublisher events;
    private final InterpretationStatuses interpretation;
    private final VoiceNotifications voices;
    private final CallConnectionService calls;
    private final RoomPresence presence;
    private final RoomCleanupJobs cleanup;
    private final MemberAccounts accounts;

    PartyRoomService(
            RoomRepository rooms,
            RoomParticipation participation,
            RoomTokenService tokens,
            RoomStateService state,
            ConsentHistory history,
            RoomEventPublisher events,
            InterpretationStatuses interpretation,
            VoiceNotifications voices,
            CallConnectionService calls,
            RoomPresence presence,
            RoomCleanupJobs cleanup,
            MemberAccounts accounts) {
        this.accounts = accounts;
        this.cleanup = cleanup;
        this.presence = presence;
        this.calls = calls;
        this.interpretation = interpretation;
        this.voices = voices;
        this.rooms = rooms;
        this.participation = participation;
        this.tokens = tokens;
        this.state = state;
        this.history = history;
        this.events = events;
    }

    @Transactional
    public CreateRoomResponse create(
            CreateRoomRequest request, Supplier<CurrentUser> identify, String inviteBase) {
        var maps = GAME_MAPS.get(request.game());
        if (Names.invalid(request.name(), MAX_ROOM_NAME_LENGTH)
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
            var issued = retryEntry(host);
            return new CreateRoomResponse(
                    host.roomId(),
                    host.participantId(),
                    issued.roomToken(),
                    issued.livekitToken(),
                    inviteBase + link);
        }
        requireNoActiveRoom(user, identify);
        saveMemberEntry(user, entry);
        String roomId = "r_" + UUID.randomUUID();
        rooms.createRoom(roomId, request);
        String link = UUID.randomUUID().toString().replace("-", "");
        if (!rooms.insertInvite(roomId, link, true)) {
            throw new ApiException(ErrorCode.INTERNAL_ERROR);
        }
        state.onRoomCreated(roomId, request.game(), request.map());
        var response = enter(roomId, user, request.nickname(), entry, notice, 1, 1, true, key);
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
            var issued = retryEntry(participant);
            return new JoinRoomResponse(
                    roomId, participant.participantId(), issued.roomToken(), issued.livekitToken());
        }
        if (members.size() >= room.capacity()) {
            throw new ApiException(ErrorCode.ROOM_FULL);
        }
        var user = identify.get();
        requireNoActiveRoom(user, identify);
        saveMemberEntry(user, entry);
        // 참여자는 번호순이다. 중간에 비어 있는 가장 작은 번호부터 다시 쓴다.
        int number = 1;
        for (var member : members) {
            if (member.profile().number() != number) break;
            number++;
        }
        return enter(
                roomId,
                user,
                request.nickname(),
                entry,
                notice,
                number,
                members.size() + 1,
                false,
                key);
    }

    // 입장 응답 유실만 복구한다. 다른 화면이나 통화가 시작된 후에는 이동 확인을 거친다.
    private RoomTokens retryEntry(RoomParticipant me) {
        var state =
                rooms.recovery(me, true).orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
        if (!state.consented()) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
        if (state.version() != 0
                || state.sid() != null
                || state.deadline() != null
                || state.reserved()
                || presence.online(me)) {
            throw new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
        }
        return tokens.replace(me, tokens.currentHash(me), null);
    }

    private void requireNoActiveRoom(CurrentUser user, Supplier<CurrentUser> identify) {
        rooms.lockEntry(user);
        // 잠금을 기다리는 동안 로그아웃하거나 로그인했으면 끝난 세션으로 입장하게 된다.
        if (!user.equals(identify.get())) throw new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
        // 잠금을 기다리는 동안 커밋된 참여 기록까지 보도록 별도 쿼리로 읽는다.
        var active = rooms.activeParticipations(user);
        if (active.isEmpty()) return;
        throw new ApiException(
                active.stream().anyMatch(me -> startedHere(user, me))
                        ? ErrorCode.FORBIDDEN
                        : ErrorCode.IN_ROOM_ON_OTHER_DEVICE);
    }

    private boolean startedHere(CurrentUser user, RoomParticipant me) {
        return user.type() == CurrentUser.Type.GUEST
                || rooms.recovery(me, false)
                        .filter(state -> Objects.equals(state.owner(), user.ownerSessionRef()))
                        .isPresent();
    }

    // 회원은 화면이 보낸 동의가 아니라 계정에 저장된 동의로 판정한다. 다른 기기에서 동의를 끈 뒤에도 이 화면은 켜진 줄 알 수 있다.
    private void saveMemberEntry(CurrentUser user, JoinRoomRequest entry) {
        if (user.type() == CurrentUser.Type.MEMBER) {
            accounts.enterRoom(user.userId(), entry.speakLang(), entry.listenLang());
        }
    }

    private List<Member> activeMembers(String roomId) {
        var members = rooms.activeMembers(roomId);
        if (members.isEmpty()) {
            throw new ApiException(ErrorCode.INVITE_EXPIRED);
        }
        return members;
    }

    private static void validateEntry(String nickname, JoinRoomRequest entry) {
        if (Names.invalid(nickname, Names.MAX_NICKNAME_LENGTH)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        entry.consents().requireAiProcessing();
        // 샘플 소유권과 업로드 완료를 확인할 수 있을 때까지 기본 음성만 허용한다.
        if (entry.voiceSampleId() != null) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
    }

    private record EntryNotice(String version, Boolean termsAccepted) {
        EntryNotice {
            if (!NOTICE_VERSION.equals(version) || termsAccepted == null) {
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            }
            if (!termsAccepted) {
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
            int count,
            boolean host,
            @Nullable EntryRequest key) {
        String participantId = "p_" + UUID.randomUUID();
        rooms.addMember(roomId, participantId, number, host, user, nickname, entry);
        // 회원은 가입할 때 계정에 동의를 남겼다. 입장할 때마다 새로 동의한 것처럼 기록하지 않는다.
        boolean guest = user.type() == CurrentUser.Type.GUEST;
        history.recordRoomEntry(
                new RoomParticipant(roomId, participantId),
                entry.consents(),
                guest,
                guest ? notice.version() : null,
                guest ? notice.termsAccepted() : null);
        rooms.saveEntry(key, participantId);
        state.onParticipantJoined(roomId, participantId);
        // 토큰이 Redis에 기록된 뒤 LiveKit 서명 또는 DB 커밋에 실패할 수 있다.
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        var profile =
                                new RoomParticipantResponse(
                                        participantId,
                                        number,
                                        Names.trim(nickname),
                                        entry.speakLang());
                        try {
                            events.publishParticipantJoined(roomId, profile, count);
                        } catch (RuntimeException e) {
                            // 전송에 실패해도 이미 확정된 입장과 토큰은 그대로 반환한다.
                            log.warn("참여자 입장 알림 전송 실패: {}", e.getClass().getSimpleName());
                        }
                    }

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
    public IssueInviteCodeResponse issueCode(RoomParticipant caller, String token) {
        String roomId = caller.roomId();
        rooms.room(roomId, true).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (tokens.find(token).filter(caller::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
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
        var response = roomResponse(room, hostId);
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
                me.consents(),
                me.version(),
                interpretation.current(caller),
                voices.current(caller));
    }

    private static RoomResponse roomResponse(RoomRepository.Room room, String hostId) {
        return new RoomResponse(
                room.name(),
                room.game(),
                room.map(),
                room.capacity(),
                room.visibility(),
                new RoomPermissions(PermissionScope.HOST, PermissionScope.ALL),
                hostId);
    }

    @Transactional
    public void leave(RoomParticipant caller, String token) {
        String roomId = caller.roomId();
        var room =
                rooms.room(roomId, true)
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        // 인증 필터를 통과한 뒤 방 잠금을 기다리는 동안 같은 참여자의 토큰이 교체될 수 있다.
        if (tokens.find(token).filter(caller::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        finalizeDeparture(caller, room);
    }

    /** 로그아웃과 계정 동의 철회처럼 방 토큰 없이 나갈 때 쓴다. 이미 나갔으면 아무 일도 하지 않는다. */
    @Transactional
    public void leaveWithoutToken(RoomParticipant me) {
        var room = rooms.room(me.roomId(), true);
        if (room.isEmpty() || rooms.recovery(me, true).isEmpty()) return;
        finalizeDeparture(me, room.get());
    }

    @Transactional
    public void leaveExpired(RoomParticipant me, long expectedVersion) {
        var room = rooms.room(me.roomId(), true);
        if (room.isEmpty()) return;
        var state = rooms.recovery(me, true).orElse(null);
        if (state == null
                || state.version() != expectedVersion
                || !state.expired()
                || state.reserved()
                || !presence.absent(me)) return;
        finalizeDeparture(me, room.get());
    }

    private void finalizeDeparture(RoomParticipant caller, RoomRepository.Room room) {
        String roomId = caller.roomId();
        boolean wasHost = rooms.markLeft(caller);
        int remaining = rooms.activeCount(roomId);
        cleanup.enqueue(caller, remaining == 0);
        if (remaining == 0) {
            rooms.deleteEmptyParty(roomId);
        }
        var updated =
                wasHost && remaining > 0
                        ? roomResponse(room, rooms.promotePartyHost(roomId))
                        : null;
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        finishLeave(caller, remaining, updated);
                    }
                });
        state.onParticipantLeft(roomId, remaining == 0);
    }

    private void finishLeave(
            RoomParticipant caller, int remaining, @Nullable RoomResponse updated) {
        var roomId = caller.roomId();
        var participantId = caller.participantId();
        // 웹소켓 전송이 지연되더라도 방 토큰 폐기와 통화 종료 요청을 먼저 처리한다.
        try {
            calls.disconnect(roomId, participantId);
        } catch (RuntimeException e) {
            log.error("퇴장 후 통화 연결 정리 실패: {}", e.getClass().getSimpleName());
        }
        try {
            presence.clear(caller);
        } catch (RuntimeException e) {
            log.warn("퇴장 후 접속 상태 삭제 실패: {}", e.getClass().getSimpleName());
        }
        try {
            events.publishParticipantLeft(
                    roomId, participantId, remaining, ParticipantLeaveReason.LEFT);
        } catch (RuntimeException e) {
            log.warn("참여자 퇴장 알림 전송 실패: {}", e.getClass().getSimpleName());
        }
        if (updated != null) {
            try {
                events.publishRoomUpdated(roomId, updated);
            } catch (RuntimeException e) {
                log.warn("방장 승계 알림 전송 실패: {}", e.getClass().getSimpleName());
            }
        }
    }

    private static Member member(RoomParticipant caller, List<Member> members) {
        return members.stream()
                .filter(m -> m.profile().participantId().equals(caller.participantId()))
                .findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }
}
