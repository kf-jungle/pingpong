package com.pingpong.api.room;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.auth.RoomTokens;
import com.pingpong.api.call.CallConnectionService;
import com.pingpong.api.call.InterpretationStatuses;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Names;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.consent.ConsentHistory;
import com.pingpong.api.game.Games;
import com.pingpong.api.glossary.RoomTermService;
import com.pingpong.api.member.ServerAccess;
import com.pingpong.api.profile.MemberAccounts;
import com.pingpong.api.room.RoomRepository.Member;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import com.pingpong.api.voice.VoiceNotifications;
import com.pingpong.api.websocket.ParticipantLeaveReason;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.security.SecureRandom;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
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

    static final String NOTICE_VERSION = "room-entry-v6";
    static final int DEFAULT_PAGE_SIZE = 20;
    static final int MAX_PAGE_SIZE = 100;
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
    private final RoomTermService terms;
    private final ServerAccess servers;
    private final ChannelAccess channels;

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
            MemberAccounts accounts,
            RoomTermService terms,
            ServerAccess servers,
            ChannelAccess channels) {
        this.servers = servers;
        this.channels = channels;
        this.accounts = accounts;
        this.terms = terms;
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
        if (Names.invalid(request.name(), RoomLimits.MAX_NAME_LENGTH)
                || request.capacity() < RoomLimits.MIN_CAPACITY
                || request.capacity() > RoomLimits.MAX_CAPACITY
                || !Games.supports(request.game(), request.map())) {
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
        String link = issueLink(roomId);
        state.onRoomCreated(roomId, request.game(), request.map());
        var response = enter(roomId, user, request.nickname(), entry, notice, 1, 1, true, key);
        return new CreateRoomResponse(
                roomId,
                response.participantId(),
                response.roomToken(),
                response.livekitToken(),
                inviteBase + link);
    }

    @Transactional(readOnly = true)
    public PublicRoomPage publicRooms(
            @Nullable String game,
            @Nullable Lang lang,
            @Nullable String before,
            @Nullable Integer limit,
            @Nullable String sidebarViewer,
            boolean summary) {
        int size = limit == null ? DEFAULT_PAGE_SIZE : limit;
        if (size < 1
                || (summary && (sidebarViewer == null || before != null || limit != null))
                || size > MAX_PAGE_SIZE
                || (game != null && !Games.supports(game, null))
                || (before != null && !before.matches("[A-Za-z0-9_-]{1,128}"))) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        if (summary && sidebarViewer != null) {
            return new PublicRoomPage(
                    List.of(), null, rooms.countPublicRooms(game, lang, sidebarViewer));
        }
        var page = rooms.publicRooms(game, lang, before, size + 1, sidebarViewer);
        var items = page.stream().limit(size).map(RoomRepository.PublicRoom::item).toList();
        return new PublicRoomPage(
                items, page.size() > size ? page.get(size - 1).roomId() : null, null);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RoomSummaryResponse preview(String code, @Nullable CurrentUser user) {
        var roomId = rooms.resolveInvite(code);
        var room =
                rooms.room(roomId, false)
                        .orElseThrow(() -> new ApiException(ErrorCode.INVITE_EXPIRED));
        if (room.voiceChannel() != null || room.capacity() == null)
            throw new ApiException(ErrorCode.INVITE_EXPIRED);
        if (user != null) checkReentry(roomId, user);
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
            String code,
            JoinByInviteRequest request,
            Function<Boolean, @Nullable CurrentUser> identify) {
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
        // 만석이면 새 게스트 세션을 만들지 않는다. 내보낸 회원은 재시도와 만석보다 먼저 거절한다.
        if (room.voiceChannel() != null || room.capacity() == null)
            throw new ApiException(ErrorCode.INVITE_EXPIRED);
        boolean full = members.size() >= room.capacity();
        var user = identify.apply(!full || previous.isPresent());
        if (user == null) throw new ApiException(ErrorCode.ROOM_FULL);
        return joinActive(
                roomId,
                room,
                members,
                user,
                () -> identify.apply(true),
                request.nickname(),
                entry,
                notice,
                key,
                previous);
    }

    @Transactional
    public JoinRoomResponse joinVoice(
            String channelId, VoiceEntryRequest request, Supplier<CurrentUser> identify) {
        var user = identify.get();
        if (user.type() != CurrentUser.Type.MEMBER)
            throw new ApiException(ErrorCode.LOGIN_REQUIRED);
        var key = EntryRequest.of(request.requestId(), "channel/" + channelId, request);
        var previous = rooms.previousEntry(key);
        // 권한 변경이 아직 저장되지 않은 이 입장을 못 보고 지나치지 않게, 서버와 채널을 잠근 뒤에 권한을 본다.
        servers.holdChannelPermissions(channelId);
        var channel = rooms.lockChannel(channelId, user.userId());
        channels.require(user.userId(), channelId, ChannelPermission.READ);
        // 종류를 먼저 보면 가려진 글 채널이 없는 채널과 다르게 답해 있다는 것이 드러난다.
        if (!"voice".equals(channel.type())) throw new ApiException(ErrorCode.INVALID_REQUEST);
        var nickname = request.nickname() == null ? channel.nickname() : request.nickname();
        var entry =
                new JoinRoomRequest(
                        request.speakLang(),
                        request.listenLang(),
                        request.consents(),
                        request.voiceSampleId());
        validateEntry(nickname, entry);
        var active = rooms.activeChannelRoom(channelId);
        // 모집 글이나 이전 방을 보고 선택한 사람을 같은 채널의 다음 통화로 보내지 않는다.
        if (request.expectedRoomId() != null
                && !request.expectedRoomId().equals(active.orElse(null)))
            throw new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
        if (Boolean.TRUE.equals(request.fromRecruitment()) && request.expectedRoomId() == null)
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        if (active.isPresent()) {
            var roomId = active.get();
            var room =
                    rooms.room(roomId, true)
                            .orElseThrow(() -> new ApiException(ErrorCode.ROOM_SESSION_CHANGED));
            if (Boolean.TRUE.equals(request.fromRecruitment())
                    && previous.isEmpty()
                    && room.voiceChannel().recruitmentTitle() == null)
                throw new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
            return joinActive(
                    roomId,
                    room,
                    activeMembers(roomId),
                    user,
                    identify,
                    nickname,
                    entry,
                    null,
                    key,
                    previous);
        }
        if (previous.isPresent()) throw new ApiException(ErrorCode.ROOM_SESSION_CHANGED);
        // 모집 게임은 나중에 정한다. 통화의 기본 용어집은 게임에 종속되지 않는다.
        String game = Games.NOT_CHOSEN;
        requireNoActiveRoom(user, identify);
        saveMemberEntry(user, entry);
        String id = "r_" + UUID.randomUUID();
        rooms.createChannelRoom(id, channelId, channel.name(), game);
        state.onRoomCreated(id, game, null);
        return enter(id, user, nickname, entry, null, 1, 1, true, key);
    }

    private JoinRoomResponse joinActive(
            String roomId,
            RoomRepository.Room room,
            List<Member> members,
            CurrentUser user,
            Supplier<CurrentUser> identify,
            String nickname,
            JoinRoomRequest entry,
            @Nullable EntryNotice notice,
            @Nullable EntryRequest key,
            java.util.Optional<RoomParticipant> previous) {
        checkReentry(roomId, user);
        if (previous.isPresent()) {
            var participant = previous.get();
            if (!roomId.equals(participant.roomId()))
                throw new ApiException(ErrorCode.INVALID_REQUEST);
            rooms.lockActiveOwner(participant, user, false);
            var issued = retryEntry(participant);
            return new JoinRoomResponse(
                    roomId, participant.participantId(), issued.roomToken(), issued.livekitToken());
        }
        if (room.capacity() != null && members.size() >= room.capacity())
            throw new ApiException(ErrorCode.ROOM_FULL);
        requireNoActiveRoom(user, identify);
        saveMemberEntry(user, entry);
        // 참여자는 번호순이다. 중간에 비어 있는 가장 작은 번호부터 다시 쓴다.
        int number = 1;
        for (var member : members) {
            if (member.profile().number() != number) break;
            number++;
        }
        return enter(roomId, user, nickname, entry, notice, number, members.size() + 1, false, key);
    }

    private void checkReentry(String roomId, CurrentUser user) {
        if (user.type() == CurrentUser.Type.MEMBER && rooms.wasRemoved(roomId, user.userId())) {
            throw new ApiException(ErrorCode.ROOM_REENTRY_DENIED);
        }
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
            @Nullable EntryNotice notice,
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
                guest ? Objects.requireNonNull(notice).version() : null,
                guest ? Objects.requireNonNull(notice).termsAccepted() : null);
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

    private RoomRepository.Room lockHostRoom(RoomParticipant caller, String token) {
        String roomId = caller.roomId();
        var room =
                rooms.room(roomId, true).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (tokens.find(token).filter(caller::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        if (!participation.isActive(roomId, caller.participantId())
                || !rooms.isHost(roomId, caller.participantId())) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        return room;
    }

    @Transactional
    public RoomResponse update(RoomParticipant caller, String token, UpdateRoomRequest request) {
        var room = lockHostRoom(caller, token);
        if (room.voiceChannel() != null && request.visibility() == Visibility.PUBLIC)
            throw new ApiException(ErrorCode.FORBIDDEN);
        var game = request.game() == null ? room.game() : request.game();
        boolean otherGame = !game.equals(room.game());
        // 맵은 게임마다 다르다. 게임만 바꾸면 앞 게임의 맵을 남기지 않는다.
        var map = request.hasMap() ? request.map() : otherGame ? null : room.map();
        boolean otherTerms = otherGame || !Objects.equals(map, room.map());
        if (otherTerms && !Games.supports(game, map)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var changed =
                new RoomRepository.Room(
                        room.name(),
                        game,
                        map,
                        room.capacity(),
                        request.visibility() == null ? room.visibility() : request.visibility(),
                        room.voiceChannel());
        if (changed.equals(room)) return roomResponse(room, caller.participantId());
        rooms.update(caller.roomId(), changed);
        if (otherTerms) terms.onGameChanged(caller.roomId(), game, map);
        return announceChange(caller, changed);
    }

    @Transactional
    public RoomResponse updateRecruitment(
            RoomParticipant caller, String token, String title, @Nullable String game) {
        var room = lockHostRoom(caller, token);
        if (room.voiceChannel() == null
                || (!title.isEmpty() && Names.invalid(title, RoomLimits.MAX_NAME_LENGTH)))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        if (game != null && (title.isEmpty() || !Games.supports(game, null)))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        rooms.recruit(caller, title.isEmpty() ? null : Names.trim(title), game);
        return announceChange(caller, rooms.room(caller.roomId(), false).orElseThrow());
    }

    private RoomResponse announceChange(RoomParticipant caller, RoomRepository.Room changed) {
        var response = roomResponse(changed, caller.participantId());
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        publishRoomUpdated(caller.roomId(), response);
                    }
                });
        return response;
    }

    @Transactional
    public IssueInviteCodeResponse issueCode(RoomParticipant caller, String token) {
        String roomId = caller.roomId();
        if (lockHostRoom(caller, token).voiceChannel() != null)
            throw new ApiException(ErrorCode.FORBIDDEN);
        rooms.revokeInvite(roomId, false);
        return issueNumber(roomId);
    }

    private String issueLink(String roomId) {
        String link = UUID.randomUUID().toString().replace("-", "");
        if (!rooms.insertInvite(roomId, link, true))
            throw new ApiException(ErrorCode.INTERNAL_ERROR);
        return link;
    }

    private IssueInviteCodeResponse issueNumber(String roomId) {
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
                me.host() && room.voiceChannel() == null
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
                hostId,
                room.voiceChannel());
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
        finalizeDeparture(caller, room, ParticipantLeaveReason.LEFT);
    }

    @Transactional
    public void removeParticipant(RoomParticipant caller, String token, String participantId) {
        var room = lockHostRoom(caller, token);
        if (caller.participantId().equals(participantId))
            throw new ApiException(ErrorCode.FORBIDDEN);
        finalizeDeparture(
                new RoomParticipant(caller.roomId(), participantId),
                room,
                ParticipantLeaveReason.REMOVED);
    }

    /** 로그아웃과 계정 동의 철회처럼 방 토큰 없이 나갈 때 쓴다. 이미 나갔으면 아무 일도 하지 않는다. */
    @Transactional
    public void leaveWithoutToken(RoomParticipant me) {
        leaveWithoutToken(me, ParticipantLeaveReason.LEFT);
    }

    @Transactional
    void leaveWithoutToken(RoomParticipant me, ParticipantLeaveReason reason) {
        var room = rooms.room(me.roomId(), true);
        if (room.isEmpty() || rooms.recovery(me, true).isEmpty()) return;
        finalizeDeparture(me, room.get(), reason);
    }

    /** 통화 중인 음성 채널의 이름이 바뀌면 방 이름도 맞추고 통화 중인 사람에게 알린다. */
    @Transactional
    void rename(String roomId, String name) {
        rooms.rename(roomId, name);
        rooms.activeMembers(roomId).stream()
                .filter(Member::host)
                .findFirst()
                .map(host -> new RoomParticipant(roomId, host.profile().participantId()))
                .ifPresent(host -> announceChange(host, rooms.room(roomId, false).orElseThrow()));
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
        finalizeDeparture(me, room.get(), ParticipantLeaveReason.LEFT);
    }

    private void finalizeDeparture(
            RoomParticipant participant, RoomRepository.Room room, ParticipantLeaveReason reason) {
        String roomId = participant.roomId();
        boolean removed = reason == ParticipantLeaveReason.REMOVED;
        var departure =
                rooms.markLeft(participant, removed)
                        .orElseThrow(() ->
                                new ApiException(
                                        removed ? ErrorCode.NOT_FOUND : ErrorCode.FORBIDDEN));
        if (removed && departure.guest()) {
            // 게스트는 계정으로 차단할 수 없어 입장 수단을 퇴장과 함께 교체한다.
            rooms.revokeInvite(roomId, true);
            issueLink(roomId);
            if (rooms.revokeInvite(roomId, false)) issueNumber(roomId);
        }
        int remaining = rooms.activeCount(roomId);
        cleanup.enqueue(participant, remaining == 0);
        if (remaining == 0) {
            rooms.deleteEmptyParty(roomId);
        }
        var updated =
                departure.host() && remaining > 0
                        ? roomResponse(room, rooms.promotePartyHost(roomId))
                        : null;
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        finishLeave(participant, remaining, updated, reason);
                    }
                });
        state.onParticipantLeft(roomId, remaining == 0);
    }

    private void finishLeave(
            RoomParticipant participant,
            int remaining,
            @Nullable RoomResponse updated,
            ParticipantLeaveReason reason) {
        var roomId = participant.roomId();
        var participantId = participant.participantId();
        // 웹소켓 전송이 지연되더라도 방 토큰 폐기와 통화 종료 요청을 먼저 처리한다.
        try {
            calls.disconnect(roomId, participantId);
        } catch (RuntimeException e) {
            log.error("퇴장 후 통화 연결 정리 실패: {}", e.getClass().getSimpleName());
        }
        try {
            presence.clear(participant);
        } catch (RuntimeException e) {
            log.warn("퇴장 후 접속 상태 삭제 실패: {}", e.getClass().getSimpleName());
        }
        try {
            events.publishParticipantLeft(roomId, participantId, remaining, reason);
        } catch (RuntimeException e) {
            log.warn("참여자 퇴장 알림 전송 실패: {}", e.getClass().getSimpleName());
        }
        if (updated != null) publishRoomUpdated(roomId, updated);
    }

    private void publishRoomUpdated(String roomId, RoomResponse updated) {
        try {
            events.publishRoomUpdated(roomId, updated);
        } catch (RuntimeException e) {
            log.warn("방 변경 알림 전송 실패: {}", e.getClass().getSimpleName());
        }
    }

    private static Member member(RoomParticipant caller, List<Member> members) {
        return members.stream()
                .filter(m -> m.profile().participantId().equals(caller.participantId()))
                .findFirst()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }
}
