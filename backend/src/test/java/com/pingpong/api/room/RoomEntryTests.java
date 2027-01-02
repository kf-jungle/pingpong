package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.call.CallConnectionService;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.ParticipantLeaveReason;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "room.web-origin=https://web.example.test/",
            "livekit.url=http://127.0.0.1:1",
            "pingpong.room.presence-interval=1h"
        })
class RoomEntryTests {
    @LocalServerPort int port;
    @Autowired JsonMapper json;
    @Autowired JdbcTemplate db;
    @Autowired TransactionTemplate transactions;
    @Autowired PartyRoomService rooms;
    @Autowired RoomParticipation participation;
    @Autowired RoomRecoveryService recovery;
    @Autowired RoomPresenceScanner scanner;
    @MockitoSpyBean RoomPresence presence;
    @Autowired RoomRepository repository;
    @Autowired RoomTokenService tokens;
    @Autowired StringRedisTemplate redis;
    @Autowired SessionRepository<? extends Session> sessions;
    @MockitoSpyBean RoomEventPublisher events;
    @MockitoSpyBean CallConnectionService calls;

    private final HttpClient host = browser();
    private final HttpClient guest = browser();
    private final Set<String> createdRooms = new HashSet<>();
    private final Set<String> voiceServers = new HashSet<>();
    private final Set<String> createdUsers = new HashSet<>();
    private final Set<String> memberSessions = new HashSet<>();

    private static HttpClient browser() {
        return HttpClient.newBuilder()
                .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                .build();
    }

    @AfterEach
    void closeBrowsers() {
        host.close();
        guest.close();
        memberSessions.forEach(sessions::deleteById);
        for (var createdRoomId : createdRooms) {
            db.update("DELETE FROM consent_history WHERE room_id = ?", createdRoomId);
            db.update("DELETE FROM room_invites WHERE room_id = ?", createdRoomId);
            db.update("DELETE FROM room_terms WHERE room_id = ?", createdRoomId);
            db.update("DELETE FROM participants WHERE room_id = ?", createdRoomId);
            db.update("DELETE FROM rooms WHERE room_id = ?", createdRoomId);
        }
        for (var server : voiceServers) {
            db.update("DELETE FROM channels WHERE server_id=?", server);
            db.update("DELETE FROM channel_categories WHERE server_id=?", server);
            db.update(
                    "WITH deleted AS (DELETE FROM server_members WHERE server_id=?) DELETE FROM servers WHERE server_id=?",
                    server,
                    server);
        }
        for (var userId : createdUsers) {
            db.update("DELETE FROM users WHERE user_id = ?", userId);
        }
    }

    private String example(String name) throws Exception {
        return Files.readString(Path.of("../contracts/room/" + name + ".request.json"));
    }

    private HttpResponse<String> send(
            HttpClient client, String path, String body, String token, String... headers)
            throws Exception {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1" + path))
                        .timeout(Duration.ofSeconds(10));
        if (body != null) {
            request.header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body));
        }
        if (token != null) request.header("Authorization", "Bearer " + token);
        if (headers.length > 0) request.headers(headers);
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode expect(HttpResponse<String> response, int status) {
        assertThat(response.statusCode()).isEqualTo(status);
        return json.readTree(response.body());
    }

    private void error(HttpResponse<String> response, int status, String code) {
        var body = expect(response, status);
        assertThat(body.required("code").asString()).isEqualTo(code);
        assertThat(body.has("room_token") || body.has("livekit_token")).isFalse();
    }

    private record Entry(String id, String participant, String token, String invite) {
        String path() {
            return "/rooms/" + id;
        }
    }

    private Entry create() throws Exception {
        return create(host);
    }

    private Entry independentRoom() throws Exception {
        try (var owner = browser()) {
            return create(owner);
        }
    }

    private Entry create(HttpClient owner) throws Exception {
        var data = expect(send(owner, "/rooms", example("create"), null), 201);
        createdRooms.add(data.required("room_id").asString());
        var path = URI.create(data.required("invite_url").asString()).getPath();
        assertThat(path.startsWith("/i/")).isTrue();
        var room =
                new Entry(
                        data.required("room_id").asString(),
                        data.required("participant_id").asString(),
                        data.required("room_token").asString(),
                        "/invites/" + path.substring(3));
        assertThat(participation.isActive(room.id(), room.participant())).isTrue();
        assertThat(tokens.find(room.token()))
                .contains(new RoomParticipant(room.id(), room.participant()));
        assertThat(data.required("livekit_token").asString().isBlank()).isFalse();
        return room;
    }

    @Test
    @DisplayName("방 재조회에서 복제 시도와 초대 정보는 소유자에게만 보이고 동의를 철회하면 사라진다")
    void restoresOnlyMyVoice() throws Exception {
        var room = create();
        expect(send(guest, room.invite(), null, null), 200);
        var joined = success(send(guest, room.invite() + "/join", keyed(false).toString(), null));
        String sample = "vs_" + UUID.randomUUID();
        // 녹음 파일 없이 이미 등록된 샘플의 상태만 준비한다.
        db.update(
                """
                INSERT INTO voice_uploads(sample_id,owner_type,owner_id,content_type,size_bytes,expires_at,purge_at,preview_attempts)
                SELECT ?, 'GUEST', guest_id, 'audio/wav', 100, now()+interval '1 hour', now()+interval '1 hour', 2
                FROM participants WHERE participant_id=?
                """,
                sample,
                room.participant());
        try {
            db.update(
                    "UPDATE participants SET voice_sample_consent=true,voice_sample_id=? WHERE participant_id=?",
                    sample,
                    room.participant());
            var own = expect(send(host, room.path(), null, room.token()), 200);
            var copy = own.required("voice_clone_status");
            assertThat(copy.required("voice_sample_id").asString()).isEqualTo(sample);
            assertThat(copy.required("attempt").intValue()).isEqualTo(2);
            assertThat(copy.required("state").asString()).isEqualTo("failed");
            assertThat(own.has("invite")).isTrue();
            var other =
                    expect(
                            send(
                                    guest,
                                    room.path(),
                                    null,
                                    joined.required("room_token").asString()),
                            200);
            assertThat(other.required("voice_clone_status").isNull()).isTrue();
            assertThat(other.has("invite")).isFalse();
            assertThat(other.toString().contains(sample)).isFalse();
            db.update(
                    "UPDATE participants SET voice_sample_consent=false, voice_sample_id=null WHERE participant_id=?",
                    room.participant());
            assertThat(
                            expect(send(host, room.path(), null, room.token()), 200)
                                    .required("voice_clone_status")
                                    .isNull())
                    .isTrue();
        } finally {
            db.update(
                    "UPDATE participants SET voice_sample_id=null WHERE participant_id=?",
                    room.participant());
            db.update("DELETE FROM voice_uploads WHERE sample_id=?", sample);
        }
    }

    private String issueCode(Entry room) throws Exception {
        var response = send(host, room.path() + "/invite-code", "", room.token());
        var code = expect(response, 200).required("room_code");
        assertThat(code.isString() && code.asString().matches("[0-9]{6}")).isTrue();
        return code.asString();
    }

    @Test
    @DisplayName("없는 초대와 만료된 초대는 세션을 만들지 않고 유효한 초대 조회만 게스트 쿠키를 준다")
    void startsSessionOnlyForValidPreview() throws Exception {
        var room = create();
        var expired = "/invites/" + issueCode(room);
        issueCode(room);
        var cookies = ((CookieManager) guest.cookieHandler().orElseThrow()).getCookieStore();
        error(send(guest, "/invites/unknown", null, null), 404, "INVITE_NOT_FOUND");
        assertThat(cookies.getCookies().isEmpty()).isTrue();
        error(send(guest, expired, null, null), 410, "INVITE_EXPIRED");
        assertThat(cookies.getCookies().isEmpty()).isTrue();
        expect(send(guest, room.invite(), null, null), 200);
        assertThat(cookies.getCookies().isEmpty()).isFalse();
    }

    @Test
    @DisplayName("제거된 개발용 경로로 게스트 쿠키를 받을 수 없다")
    void rejectsRemovedMockSession() throws Exception {
        var response = send(guest, "/dev/guest-session", "", null);
        assertThat(response.statusCode()).isEqualTo(401);
        assertThat(response.headers().allValues("Set-Cookie").isEmpty()).isTrue();
        var cookies = ((CookieManager) guest.cookieHandler().orElseThrow()).getCookieStore();
        assertThat(cookies.getCookies().isEmpty()).isTrue();
    }

    @Test
    @DisplayName("게스트는 방 생성 응답을 잃어도 사전 발급한 세션과 같은 요청으로 방과 참여자를 복구한다")
    void recoversRoomWithPreparedGuestSession() throws Exception {
        assertThat(send(guest, "/guest-sessions", "", null).statusCode()).isEqualTo(204);
        var body = keyed(true).toString();
        var firstResponse = send(guest, "/rooms", body, null);
        assertThat(firstResponse.headers().allValues("Set-Cookie")).isEmpty();
        var first = success(firstResponse);
        assertThat(send(guest, "/guest-sessions", "", null).statusCode()).isEqualTo(204);
        var retry = success(send(guest, "/rooms", body, null));
        sameEntry(first, retry, true);
        assertEntryHistory(
                retry.required("room_id").asString(),
                retry.required("participant_id").asString(),
                1);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("방 이름은 26자, 생성·초대 입장 닉네임은 20자까지 양끝 공백을 빼고 UTF-16 단위로 검사한다")
    void validatesEntryNames(boolean creating) throws Exception {
        var path = creating ? "/rooms" : create().invite() + "/join";
        var request = keyed(creating);
        var name = "방".repeat(24) + "🎮";
        var nickname = "닉".repeat(18) + "🎮";
        if (creating) {
            request.put("name", name + "방");
            error(send(guest, path, request.toString(), null), 422, "INVALID_REQUEST");
            request.put("name", " " + name + "\u00a0");
        }
        for (var invalid : List.of(nickname + "닉", " \u00a0\ufeff", "닉\0")) {
            request.put("nickname", invalid);
            error(send(guest, path, request.toString(), null), 422, "INVALID_REQUEST");
        }
        request.put("nickname", "\ufeff" + nickname + " ");
        var data = success(send(guest, path, request.toString(), null));
        var roomId = data.required("room_id").asString();
        var participantId = data.required("participant_id").asString();
        if (creating) {
            assertThat(
                            db.queryForObject(
                                    "SELECT name FROM rooms WHERE room_id = ?",
                                    String.class,
                                    roomId))
                    .isEqualTo(name);
        }
        assertThat(
                        db.queryForObject(
                                "SELECT nickname FROM participants WHERE participant_id = ?",
                                String.class,
                                participantId))
                .isEqualTo(nickname);
    }

    private CurrentUser member() {
        var id = "u_" + UUID.randomUUID();
        db.update("INSERT INTO users (user_id, nickname, tag) VALUES (?, ?, '0001')", id, id);
        createdUsers.add(id);
        return new CurrentUser(CurrentUser.Type.MEMBER, id, null);
    }

    private RoomParticipant addParticipation(CurrentUser user, String prefix, int offsetSeconds)
            throws Exception {
        var room = independentRoom();
        var participantId = prefix + UUID.randomUUID();
        db.update(
                """
                INSERT INTO participants (
                    participant_id, room_id, user_id, guest_id, number, nickname, is_host,
                    joined_at, speak_lang, listen_lang, interpretation_on, voice_clone_on,
                    transcript_consent, ai_processing_consent, voice_sample_consent)
                VALUES (?, ?, ?, ?, 2, '동명이인', false,
                    TIMESTAMPTZ '2026-01-01 00:00:00+00' + ? * INTERVAL '1 second',
                    'ko', 'en', false, false, false, true, false)
                """,
                participantId,
                room.id(),
                user.userId(),
                user.guestId(),
                offsetSeconds);
        return new RoomParticipant(room.id(), participantId);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("회원과 게스트는 ID가 같아도 본인의 활성 참여만 입장 시각과 참여자 ID 순서로 모두 조회한다")
    void listsOnlyOwnActiveParticipations(boolean asMember) throws Exception {
        var account = member();
        var anonymous = new CurrentUser(CurrentUser.Type.GUEST, null, account.userId());
        var user = asMember ? account : anonymous;
        var other = asMember ? anonymous : account;
        var isolated = addParticipation(other, "p0_", 0);
        assertThat(repository.activeParticipations(user)).isEmpty();

        var later = addParticipation(user, "p1_", 1);
        assertThat(repository.activeParticipations(user)).containsExactly(later);
        var second = addParticipation(user, "p3_", 0);
        var first = addParticipation(user, "p2_", 0);
        assertThat(repository.activeParticipations(user)).containsExactly(first, second, later);

        db.update(
                "UPDATE participants SET left_at = CURRENT_TIMESTAMP WHERE participant_id = ?",
                second.participantId());
        assertThat(repository.activeParticipations(user)).containsExactly(first, later);
        assertThat(repository.activeParticipations(other)).containsExactly(isolated);
    }

    private Callable<JoinRoomResponse> entryAttempt(CurrentUser user, boolean creating)
            throws Exception {
        if (creating) {
            var request = json.treeToValue(keyed(true), CreateRoomRequest.class);
            return () -> {
                var result = rooms.create(request, () -> user, "/i/");
                return new JoinRoomResponse(
                        result.roomId(),
                        result.participantId(),
                        result.roomToken(),
                        result.livekitToken());
            };
        }
        var code = independentRoom().invite().substring("/invites/".length());
        var request = json.treeToValue(keyed(false), JoinByInviteRequest.class);
        return () -> rooms.join(code, request, allowNewGuest -> user);
    }

    private Optional<JoinRoomResponse> raceEntry(
            CyclicBarrier start, Callable<JoinRoomResponse> attempt) throws Exception {
        start.await(5, TimeUnit.SECONDS);
        try {
            return Optional.of(attempt.call());
        } catch (ApiException error) {
            assertThat(error.errorCode()).isEqualTo(ErrorCode.FORBIDDEN);
            return Optional.empty();
        }
    }

    @ParameterizedTest(name = "{0} · {1}와 {2}")
    @CsvSource({
        "회원, 생성, 생성", "회원, 생성, 입장", "회원, 입장, 입장",
        "게스트, 생성, 생성", "게스트, 생성, 입장", "게스트, 입장, 입장"
    })
    @DisplayName("같은 사용자가 동시에 서로 다른 방에 참여하면 한 건만 성공하고 퇴장 확정 뒤 나머지를 허용한다")
    void serializesAcrossRooms(String identity, String first, String second) throws Exception {
        var user =
                identity.equals("회원")
                        ? member()
                        : new CurrentUser(CurrentUser.Type.GUEST, null, "g_" + UUID.randomUUID());
        var one = entryAttempt(user, first.equals("생성"));
        var two = entryAttempt(user, second.equals("생성"));
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var a = pool.submit(() -> raceEntry(start, one));
            var b = pool.submit(() -> raceEntry(start, two));
            var left = a.get(15, TimeUnit.SECONDS);
            var right = b.get(15, TimeUnit.SECONDS);
            left.ifPresent(result -> createdRooms.add(result.roomId()));
            right.ifPresent(result -> createdRooms.add(result.roomId()));
            assertThat(left.isPresent()).isNotEqualTo(right.isPresent());
            var winner = left.orElseGet(right::orElseThrow);
            var active = new RoomParticipant(winner.roomId(), winner.participantId());
            assertThat(repository.activeParticipations(user)).containsExactly(active);
            assertThat(tokens.find(winner.roomToken())).contains(active);

            db.update(
                    "UPDATE participants SET left_at = CURRENT_TIMESTAMP WHERE participant_id = ?",
                    winner.participantId());
            var next = (left.isPresent() ? two : one).call();
            createdRooms.add(next.roomId());
            assertThat(next.roomId()).isNotEqualTo(winner.roomId());
            assertThat(repository.activeParticipations(user))
                    .containsExactly(new RoomParticipant(next.roomId(), next.participantId()));
        }
    }

    @Test
    @DisplayName("다른 방 생성과 입장을 거절해도 기존 토큰과 상대 방의 마지막 자리는 유지한다")
    void protectsCurrentRoomAndOtherSeat() throws Exception {
        var current = create();
        var other = independentRoom();
        var create = keyed(true);
        var join = keyed(false);
        error(send(host, "/rooms", create.toString(), null), 403, "FORBIDDEN");
        error(send(host, other.invite() + "/join", join.toString(), null), 403, "FORBIDDEN");
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM room_entry_requests WHERE request_id IN (?, ?)",
                                Integer.class,
                                UUID.fromString(create.required("request_id").asString()),
                                UUID.fromString(join.required("request_id").asString())))
                .isZero();
        var detail = expect(send(host, current.path(), null, current.token()), 200);
        assertThat(detail.required("participants").size()).isOne();
        assertThat(
                        expect(send(guest, other.invite(), null, null), 200)
                                .required("participants")
                                .asInt())
                .isOne();
        expect(send(guest, other.invite() + "/join", example("invite-join"), null), 201);
    }

    @Test
    @DisplayName("생성·재시도·방 조회의 초대 링크는 전달 헤더가 바뀌어도 설정한 웹 주소를 쓴다")
    void usesConfiguredWebOriginForInviteLinks() throws Exception {
        var body = keyed(true).toString();
        var first = success(send(host, "/rooms", body, null));
        var roomId = first.required("room_id").asString();
        var code = repository.activeCode(roomId, true).orElseThrow();
        var expected = "https://web.example.test/i/" + code;
        var retry =
                success(send(host, "/rooms", body, null, "X-Forwarded-Host", "proxy.example.test"));
        var detail =
                expect(
                        send(
                                host,
                                "/rooms/" + roomId,
                                null,
                                retry.required("room_token").asString(),
                                "Forwarded",
                                "host=api.example.test;proto=http"),
                        200);
        assertThat(expected.equals(first.required("invite_url").asString())).isTrue();
        assertThat(expected.equals(retry.required("invite_url").asString())).isTrue();
        assertThat(expected.equals(detail.required("invite").required("invite_url").asString()))
                .isTrue();
    }

    @Test
    @DisplayName("회원은 본인의 방 생성과 입장만 복구하며 다른 회원의 요청 키로는 복구하지 못한다")
    void recoversOnlyOwnMemberEntry() throws Exception {
        var owner = member();
        var visitor = member();
        var create = json.treeToValue(keyed(true), CreateRoomRequest.class);
        var first = rooms.create(create, () -> owner, "/i/");
        createdRooms.add(first.roomId());
        var code = first.inviteUrl().substring("/i/".length());
        var join = json.treeToValue(keyed(false), JoinByInviteRequest.class);
        var joined = rooms.join(code, join, allowNewGuest -> visitor);

        var restored = rooms.create(create, () -> owner, "/i/");
        sameEntry(json.valueToTree(first), json.valueToTree(restored), true);
        var rejoined = rooms.join(code, join, allowNewGuest -> visitor);
        sameEntry(json.valueToTree(joined), json.valueToTree(rejoined), false);
        assertEntryHistory(first.roomId(), first.participantId(), 30);
        assertEntryHistory(first.roomId(), joined.participantId(), 30);

        var otherCreate =
                assertThrows(ApiException.class, () -> rooms.create(create, () -> visitor, "/i/"));
        var otherJoin =
                assertThrows(
                        ApiException.class, () -> rooms.join(code, join, allowNewGuest -> owner));
        assertThat(otherCreate.errorCode()).isEqualTo(ErrorCode.FORBIDDEN);
        assertThat(otherJoin.errorCode()).isEqualTo(ErrorCode.FORBIDDEN);
        assertThat(tokens.find(first.roomToken())).isEmpty();
        assertThat(tokens.find(joined.roomToken())).isEmpty();
        assertThat(tokens.find(restored.roomToken()))
                .contains(new RoomParticipant(first.roomId(), first.participantId()));
        assertThat(tokens.find(rejoined.roomToken()))
                .contains(new RoomParticipant(first.roomId(), joined.participantId()));
    }

    private void assertEntryHistory(String roomId, String participant, int days) {
        // 회원은 가입할 때 약관에 동의했으므로 입장 이력에 새 동의처럼 남지 않아야 한다.
        boolean guest = days == 1;
        // queryForMap은 이력이 없거나 중복이어도 실패한다.
        var row =
                db.queryForMap(
                        """
                        SELECT action, notice_version, terms_accepted, terms_checked, ai_checked,
                               ai_processing, voice_sample, transcript,
                               round(extract(epoch FROM expires_at - recorded_at))::int AS seconds
                        FROM consent_history WHERE room_id = ? AND actor_id = ?
                        """,
                        roomId,
                        participant);
        assertThat(row)
                .containsEntry("action", "SPEAK")
                .containsEntry("notice_version", guest ? "room-entry-v6" : null)
                .containsEntry("terms_accepted", guest ? true : null)
                .containsEntry("terms_checked", null)
                .containsEntry("ai_checked", null)
                .containsEntry("ai_processing", true)
                .containsEntry("voice_sample", false)
                .containsEntry("transcript", false)
                .containsEntry("seconds", days * 86400);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("안내 버전 오류와 약관 거절은 생성·입장 전에 거절한다")
    void rejectsInvalidNotice(boolean creating) throws Exception {
        var path = creating ? "/rooms" : create().invite() + "/join";
        var invalid = keyed(creating).put("notice_version", "guest-v6");
        error(send(guest, path, invalid.toString(), null), 422, "INVALID_REQUEST");
        var declined = keyed(creating).put("terms_accepted", false);
        error(send(guest, path, declined.toString(), null), 422, "CONSENT_REQUIRED");
        var cookies = ((CookieManager) guest.cookieHandler().orElseThrow()).getCookieStore();
        assertThat(cookies.getCookies()).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("생성·초대 입장에서 약관 동의나 안내 버전이 누락되거나 null이면 최초 동의를 기록하지 않는다")
    void requiresCompleteNotice(boolean creating) throws Exception {
        var path = creating ? "/rooms" : create().invite() + "/join";
        var request = keyed(creating);
        request.withObjectProperty("consents").put("voice_sample", true).put("transcript", true);
        for (String field : List.of("terms_accepted", "notice_version")) {
            var missing = request.deepCopy();
            missing.remove(field);
            error(send(guest, path, missing.toString(), null), 422, "INVALID_REQUEST");
            missing.putNull(field);
            error(send(guest, path, missing.toString(), null), 422, "INVALID_REQUEST");
        }
        var legacy = request.deepCopy();
        legacy.remove("terms_accepted");
        legacy.remove("notice_version");
        error(send(guest, path, legacy.toString(), null), 422, "INVALID_REQUEST");
        assertThat(
                        ((CookieManager) guest.cookieHandler().orElseThrow())
                                .getCookieStore()
                                .getCookies())
                .isEmpty();
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM room_entry_requests WHERE request_id = ?",
                                Integer.class,
                                UUID.fromString(request.required("request_id").asString())))
                .isZero();

        // 누락된 값을 보완한 동일 요청은 한 번만 저장하고 선택 동의도 유지한다.
        var joined = success(send(guest, path, request.toString(), null));
        sameEntry(joined, success(send(guest, path, request.toString(), null)), creating);
        var participant = joined.required("participant_id").asString();
        assertThat(
                        db.queryForMap(
                                """
                                SELECT notice_version, terms_accepted, voice_sample, transcript
                                FROM consent_history WHERE room_id = ? AND actor_id = ?
                                """,
                                joined.required("room_id").asString(),
                                participant))
                .containsEntry("notice_version", "room-entry-v6")
                .containsEntry("terms_accepted", true)
                .containsEntry("voice_sample", true)
                .containsEntry("transcript", true);
        request.remove("terms_accepted");
        error(send(guest, path, request.toString(), null), 422, "INVALID_REQUEST");
    }

    @Test
    @DisplayName("방장은 확정된 새 입장만 한 번 수신하며 빈 번호를 채워도 실제 인원수를 받는다")
    void publishesOnlyCommittedJoins() throws Exception {
        var room = create();
        db.update("UPDATE rooms SET capacity = 3 WHERE room_id = ?", room.id());
        var code = repository.activeCode(room.id(), true).orElseThrow();
        var existing = member();
        var result =
                rooms.join(
                        code,
                        json.treeToValue(keyed(false), JoinByInviteRequest.class),
                        allowNewGuest -> existing);
        db.update(
                "UPDATE participants SET number = 3 WHERE participant_id = ?",
                result.participantId());

        var messages = new LinkedBlockingQueue<String>();
        var socket =
                host.newWebSocketBuilder()
                        .connectTimeout(Duration.ofSeconds(5))
                        .buildAsync(
                                URI.create("ws://localhost:" + port + "/ws/rooms/" + room.id()),
                                new WebSocket.Listener() {
                                    private final StringBuilder buffer = new StringBuilder();

                                    @Override
                                    public CompletionStage<?> onText(
                                            WebSocket ws, CharSequence text, boolean last) {
                                        buffer.append(text);
                                        if (last) {
                                            messages.add(buffer.toString());
                                            buffer.setLength(0);
                                        }
                                        ws.request(1);
                                        return null;
                                    }
                                })
                        .join();
        try {
            socket.sendText(
                            "{\"type\":\"auth\",\"data\":{\"room_token\":\""
                                    + room.token()
                                    + "\"}}",
                            true)
                    .join();
            assertThat(
                            json.readTree(messages.poll(5, TimeUnit.SECONDS))
                                    .required("type")
                                    .asString())
                    .isEqualTo("auth.ok");

            var visitor = member();
            var rolledBack = json.treeToValue(keyed(false), JoinByInviteRequest.class);
            transactions.executeWithoutResult(status -> {
                rooms.join(code, rolledBack, allowNewGuest -> visitor);
                status.setRollbackOnly();
            });

            var body = keyed(false).toString();
            var path = room.invite() + "/join";
            var joined = success(send(guest, path, body, null));
            sameEntry(joined, success(send(guest, path, body, null)), false);
            var event = json.readTree(messages.poll(5, TimeUnit.SECONDS));
            assertThat(event.required("type").asString()).isEqualTo("participant.joined");
            var data = event.required("data");
            assertThat(data.required("count").asInt()).isEqualTo(3);
            var profile = data.required("participant");
            assertThat(profile.required("participant_id"))
                    .isEqualTo(joined.required("participant_id"));
            assertThat(profile.required("number").asInt()).isEqualTo(2);
            assertThat(messages.poll(250, TimeUnit.MILLISECONDS)).isNull();
        } finally {
            socket.abort();
        }
    }

    @Test
    @DisplayName("참여자 저장 뒤 생성 트랜잭션을 되돌리면 최초 동의 이력도 남지 않는다")
    void rollsBackEntryHistory() throws Exception {
        var request = json.treeToValue(keyed(true), CreateRoomRequest.class);
        var owner = member();
        var roomId =
                transactions.execute(status -> {
                    var result = rooms.create(request, () -> owner, "/i/");
                    assertEntryHistory(result.roomId(), result.participantId(), 30);
                    verify(events, never()).publishParticipantJoined(anyString(), any(), anyInt());
                    status.setRollbackOnly();
                    return result.roomId();
                });
        verify(events, never()).publishParticipantJoined(eq(roomId), any(), anyInt());
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM consent_history WHERE room_id = ?",
                                Integer.class,
                                roomId))
                .isZero();
    }

    private ObjectNode keyed(boolean creating) throws Exception {
        var data = (ObjectNode) json.readTree(example(creating ? "create" : "invite-join"));
        return data.put("request_id", UUID.randomUUID().toString());
    }

    private JsonNode success(HttpResponse<String> response) {
        var data = expect(response, 201);
        createdRooms.add(data.required("room_id").asString());
        return data;
    }

    private void sameEntry(JsonNode first, JsonNode retry, boolean creating) {
        assertThat(retry.required("room_id")).isEqualTo(first.required("room_id"));
        assertThat(retry.required("participant_id")).isEqualTo(first.required("participant_id"));
        if (creating) {
            assertThat(retry.required("invite_url").equals(first.required("invite_url"))).isTrue();
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("생성과 만석 입장 재시도는 같은 참여자의 방 토큰만 교체하고 기존 초대와 상태를 유지한다")
    void recoversSameEntry(boolean creating) throws Exception {
        var seed = create();
        expect(send(guest, seed.invite(), null, null), 200);
        var path = creating ? "/rooms" : seed.invite() + "/join";
        var body = keyed(creating).toString();
        var first = success(send(guest, path, body, null));
        var roomId = first.required("room_id").asString();
        var participant = first.required("participant_id").asString();
        var key = "room:" + roomId + ":state";
        var before = redis.opsForValue().get(key);
        assertThat(before != null).isTrue();
        var retry = success(send(guest, path, body, null));
        sameEntry(first, retry, creating);
        verify(events, times(1))
                .publishParticipantJoined(
                        eq(roomId),
                        argThat(profile -> profile.participantId().equals(participant)),
                        eq(creating ? 1 : 2));
        assertEntryHistory(roomId, participant, 1);
        assertThat(before.equals(redis.opsForValue().get(key))).isTrue();
        var old = first.required("room_token").asString();
        var current = retry.required("room_token").asString();
        error(send(guest, "/rooms/" + roomId, null, old), 401, "ROOM_TOKEN_INVALID");
        var detail = expect(send(guest, "/rooms/" + roomId, null, current), 200);
        assertThat(detail.required("participants").size()).isEqualTo(creating ? 1 : 2);
        assertThat(tokens.find(current)).contains(new RoomParticipant(roomId, participant));
        var jwt = retry.required("livekit_token").asString().split("\\.");
        assertThat(jwt.length).isEqualTo(3);
        var claims = json.readTree(Base64.getUrlDecoder().decode(jwt[1]));
        assertThat(claims.required("sub").asString()).isEqualTo(participant);
        assertThat(claims.required("video").required("room").asString()).isEqualTo(roomId);
        // 게스트도 화면과 소리를 공유할 수 있고 카메라는 아직 보낼 수 없다.
        assertThat(claims.required("video").required("canPublishSources").valueStream())
                .extracting(source -> source.asString())
                .containsExactlyInAnyOrder("microphone", "screen_share", "screen_share_audio");
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("요청 키가 같아도 다른 세션과 바뀐 입력, 퇴장한 참여자에게는 토큰을 주지 않는다")
    void rejectsUnrelatedRetries(boolean creating) throws Exception {
        var seed = create();
        expect(send(guest, seed.invite(), null, null), 200);
        var path = creating ? "/rooms" : seed.invite() + "/join";
        var request = keyed(creating);
        var body = request.toString();
        var invalid = request.deepCopy().put("request_id", "00000000-0000-1000-8000-000000000000");
        error(send(guest, path, invalid.toString(), null), 422, "INVALID_REQUEST");
        var first = success(send(guest, path, body, null));
        var participant = first.required("participant_id").asString();
        var roomId = first.required("room_id").asString();
        var token = first.required("room_token").asString();
        error(send(host, path, body, null), 403, "FORBIDDEN");
        var changed = request.deepCopy().put("nickname", "변경된 이름");
        error(send(guest, path, changed.toString(), null), 422, "INVALID_REQUEST");
        var consent = request.deepCopy();
        consent.withObjectProperty("consents").put("ai_processing", false);
        error(send(guest, path, consent.toString(), null), 422, "CONSENT_REQUIRED");
        if (!creating) {
            error(
                    send(guest, "/invites/" + issueCode(seed) + "/join", body, null),
                    422,
                    "INVALID_REQUEST");
            error(send(guest, path, keyed(false).toString(), null), 409, "ROOM_FULL");
            error(send(guest, path, example("invite-join"), null), 409, "ROOM_FULL");
        }
        assertThat(tokens.find(token)).contains(new RoomParticipant(roomId, participant));
        db.update(
                "UPDATE participants SET left_at = CURRENT_TIMESTAMP WHERE participant_id = ?",
                participant);
        tokens.revoke(roomId, participant);
        error(send(guest, path, body, null), 403, "FORBIDDEN");
        assertThat(participation.isActive(roomId, participant)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("동일 키로 동시에 생성하거나 입장해도 한 참여자와 한 개의 유효한 방 토큰만 남는다")
    void serializesSameRequest(boolean creating) throws Exception {
        var seed = create();
        expect(send(guest, seed.invite(), null, null), 200);
        var path = creating ? "/rooms" : seed.invite() + "/join";
        var body = keyed(creating).toString();
        var start = new CyclicBarrier(2);
        Callable<HttpResponse<String>> submit =
                () -> {
                    start.await(5, TimeUnit.SECONDS);
                    return send(guest, path, body, null);
                };
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var a = pool.submit(submit);
            var b = pool.submit(submit);
            var left = a.get();
            var right = b.get();
            var first = success(left.statusCode() == 201 ? left : right);
            var other = left.statusCode() == 201 ? right : left;
            // 첫 트랜잭션이 아직 처리 중이면 거절되고, 이미 확정됐다면 같은 참여자가 복구된다.
            if (other.statusCode() == 429) {
                error(other, 429, "TOO_MANY_REQUESTS");
                assertThat(tokens.find(first.required("room_token").asString())).isPresent();
            } else {
                var second = success(other);
                sameEntry(first, second, creating);
                assertThat(tokens.find(first.required("room_token").asString()).isPresent())
                        .isNotEqualTo(
                                tokens.find(second.required("room_token").asString()).isPresent());
            }
            var roomId = first.required("room_id").asString();
            assertEntryHistory(roomId, first.required("participant_id").asString(), 1);
            int expected = creating ? 1 : 2;
            assertThat(
                            db.queryForObject(
                                    "SELECT count(*) FROM participants WHERE room_id = ?",
                                    Integer.class,
                                    roomId))
                    .isEqualTo(expected);
            var state = json.readTree(redis.opsForValue().get("room:" + roomId + ":state"));
            assertThat(state.required("version").intValue()).isEqualTo(expected);
            assertThat(state.required("participants").size()).isEqualTo(expected);
        }
    }

    // 로그인 제공자만 대신하고 실제 세션 저장소와 HTTP 인증 필터를 거친다.
    private <S extends Session> String memberCookie(SessionRepository<S> store, String userId) {
        var session = store.createSession();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        userId, null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        store.save(session);
        memberSessions.add(session.getId());
        return "SESSION=" + Base64.getEncoder().encodeToString(session.getId().getBytes());
    }

    private JsonNode search(String cookie, String query) throws Exception {
        return expect(send(guest, "/rooms" + query, null, null, "Cookie", cookie), 200);
    }

    private HttpResponse<String> patchRoom(Entry room, String token, String body) throws Exception {
        var uri = URI.create("http://localhost:" + port + "/api/v1" + room.path());
        var request =
                HttpRequest.newBuilder(uri)
                        .timeout(Duration.ofSeconds(10))
                        .header("Content-Type", "application/json")
                        .header("Authorization", "Bearer " + token)
                        .method("PATCH", HttpRequest.BodyPublishers.ofString(body));
        return host.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("사이드바에서만 공개 방의 음성 참여자를 번호순으로 조회하고 통화만 나가면 자리만 유지한다")
    void publicVoiceRoster() throws Exception {
        var room = create();
        var cookie = memberCookie(sessions, member().userId());
        String query = "?sidebar=true&limit=3";
        error(send(host, "/rooms" + query, null, room.token()), 401, "LOGIN_REQUIRED");
        db.update("UPDATE participants SET livekit_sid = 'test-sid' WHERE room_id = ?", room.id());
        assertThat(search(cookie, query).required("items").size()).isZero();
        expect(patchRoom(room, room.token(), "{\"visibility\":\"public\"}"), 200);
        assertThat(search(cookie, "").at("/items/0").has("voice_participants")).isFalse();
        var summary = "?sidebar=true&summary=true";
        assertThat(search(cookie, summary))
                .isEqualTo(
                        json.readTree(
                                Path.of("../contracts/room/public-rooms-summary.response.json")
                                        .toFile()));
        assertThat(search(cookie, summary + "&lang=en").required("total").asLong()).isZero();
        error(
                send(guest, "/rooms?summary=true", null, null, "Cookie", cookie),
                422,
                "INVALID_REQUEST");
        error(
                send(guest, "/rooms" + summary + "&limit=1", null, null, "Cookie", cookie),
                422,
                "INVALID_REQUEST");
        assertThat(search(cookie, "").has("total")).isFalse();
        var onlyHost = search(cookie, query).at("/items/0/voice_participants");
        assertThat(onlyHost.size()).isOne();
        var fixture =
                json.readTree(
                        Path.of("../contracts/room/public-rooms-sidebar.response.json").toFile());
        assertThat(onlyHost.required(0).propertyNames())
                .isEqualTo(fixture.at("/items/0/voice_participants/0").propertyNames());
        assertThat(onlyHost.at("/0/speak_lang").asString()).isEqualTo("ko");
        JsonNode joined;
        try (var other = browser()) {
            joined = success(send(other, room.invite() + "/join", keyed(false).toString(), null));
        }
        // 정원이 찬 방은 음성 명단도 노출하지 않는다.
        assertThat(search(cookie, summary).required("total").asLong()).isZero();
        assertThat(search(cookie, query).required("items").size()).isZero();
        db.update("UPDATE rooms SET capacity = 4 WHERE room_id = ?", room.id());
        assertThat(search(cookie, query).at("/items/0/voice_participants")).isEqualTo(onlyHost);
        var peer = joined.required("participant_id").asString();
        db.update(
                "UPDATE participants SET livekit_sid = 'second-sid', nickname = '새벽' WHERE participant_id = ?",
                peer);
        var both = search(cookie, query + "&lang=en").at("/items/0");
        assertThat(both.propertyNames()).isEqualTo(fixture.at("/items/0").propertyNames());
        assertThat(both.at("/voice_participants/0")).isEqualTo(onlyHost.required(0));
        assertThat(both.at("/voice_participants/1/nickname").asString()).isEqualTo("새벽");
        assertThat(both.at("/voice_participants/1/speak_lang").asString()).isEqualTo("en");
        db.update(
                "UPDATE participants SET reconnect_deadline_at = now() + interval '1 minute' WHERE participant_id = ?",
                peer);
        assertThat(search(cookie, query).at("/items/0/voice_participants")).isEqualTo(onlyHost);
        db.update(
                "UPDATE participants SET reconnect_deadline_at = NULL, resume_until = now() + interval '1 minute' WHERE participant_id = ?",
                peer);
        assertThat(search(cookie, query).at("/items/0/voice_participants")).isEqualTo(onlyHost);
        db.update(
                "UPDATE participants SET livekit_sid = NULL, resume_until = NULL WHERE room_id = ?",
                room.id());
        var silent = search(cookie, query).at("/items/0");
        assertThat(silent.required("participants").asInt()).isEqualTo(2);
        assertThat(silent.required("voice_participants").size()).isZero();
        db.update(
                "UPDATE room_invites SET revoked_at = now() WHERE room_id = ? AND is_link",
                room.id());
        assertThat(search(cookie, query).required("items").size()).isZero();
    }

    @Test
    @DisplayName("참여 중이거나 내보내진 방의 명단은 사이드바 조회에서 제외한다")
    void excludesOwnAndRemovedRoomsFromSidebar() throws Exception {
        var viewer = member();
        var cookie = memberCookie(sessions, viewer.userId());
        var other = memberCookie(sessions, member().userId());
        var me = addParticipation(viewer, "p_", 0);
        db.update(
                "UPDATE rooms SET capacity = 4, visibility = 'public' WHERE room_id = ?",
                me.roomId());
        db.update(
                "UPDATE participants SET livekit_sid = 'test-sid' WHERE room_id = ? AND is_host",
                me.roomId());
        String query = "?sidebar=true";
        assertThat(search(cookie, query).required("items").size()).isZero();
        assertThat(search(other, query).at("/items/0/voice_participants").size()).isOne();
        db.update(
                "UPDATE participants SET left_at = now(), removed = true WHERE participant_id = ?",
                me.participantId());
        assertThat(search(cookie, query).required("items").size()).isZero();
        assertThat(search(other, query).at("/items/0/voice_participants").size()).isOne();
        db.update(
                "UPDATE participants SET removed = false WHERE participant_id = ?",
                me.participantId());
        assertThat(search(cookie, query).at("/items/0/voice_participants").size()).isOne();
    }

    @Test
    @DisplayName("회원만 공개 방을 찾고 언어 필터와 무관하게 전체 참여자로 빈자리를 계산한다")
    void searchesPublicRoomsBySpeakingLanguage() throws Exception {
        var room = create();
        var cookie = memberCookie(sessions, member().userId());
        error(send(host, "/rooms", null, room.token()), 401, "LOGIN_REQUIRED");
        assertThat(search(cookie, "").required("items").size()).isZero();
        expect(patchRoom(room, room.token(), "{\"visibility\":\"public\"}"), 200);
        issueCode(room);
        assertThat(search(cookie, "").at("/items/0/participants").asInt()).isOne();
        expect(patchRoom(room, room.token(), "{\"visibility\":\"private\"}"), 200);
        assertThat(search(cookie, "").required("items").size()).isZero();
        expect(patchRoom(room, room.token(), "{\"visibility\":\"public\"}"), 200);
        try (var other = browser()) {
            var entry = keyed(false).put("listen_lang", "ja");
            var joined = success(send(other, room.invite() + "/join", entry.toString(), null));
            assertThat(search(cookie, "?lang=ko").required("items").size()).isZero();
            db.update("UPDATE rooms SET capacity = 3 WHERE room_id = ?", room.id());
            var page = search(cookie, "?game=pubg&lang=en");
            var items = page.required("items");
            assertThat(items.size()).isOne();
            var item = items.required(0);
            var fixture =
                    json.readTree(Path.of("../contracts/room/public-rooms.response.json").toFile());
            assertThat(page.propertyNames()).isEqualTo(fixture.propertyNames());
            assertThat(item.propertyNames()).isEqualTo(fixture.at("/items/0").propertyNames());
            assertThat(item.required("participants").asInt()).isEqualTo(2);
            assertThat(item.required("capacity").asInt()).isEqualTo(3);
            assertThat(item.required("langs").values().stream().map(JsonNode::asString))
                    .containsExactlyInAnyOrder("ko", "en");
            assertThat(room.invite().equals("/invites/" + item.required("invite_code").asString()))
                    .isTrue();
            assertThat(search(cookie, "?lang=ja").required("items").size()).isZero();
            assertThat(search(cookie, "?game=lol").required("items").size()).isZero();
            assertThat(leave(room, joined.required("room_token").asString()).statusCode())
                    .isEqualTo(204);
            assertThat(search(cookie, "?lang=en").required("items").size()).isZero();
            assertThat(search(cookie, "").at("/items/0/participants").asInt()).isOne();
        }
        db.update(
                "UPDATE room_invites SET revoked_at = now() WHERE room_id = ? AND is_link",
                room.id());
        assertThat(search(cookie, "").required("items").size()).isZero();
    }

    @Test
    @DisplayName("공개 목록을 한 방씩 넘기면 중복 없이 끝나고 잘못된 조회 조건은 거절한다")
    void pagesPublicRooms() throws Exception {
        var cookie = memberCookie(sessions, member().userId());
        var first = create();
        var second = independentRoom();
        for (var room : List.of(first, second)) {
            expect(patchRoom(room, room.token(), "{\"visibility\":\"public\"}"), 200);
        }
        var page = search(cookie, "?limit=1");
        var next = search(cookie, "?limit=1&before=" + page.required("next_before").asString());
        assertThat(page.required("items").size()).isOne();
        assertThat(next.required("items").size()).isOne();
        assertThat(next.required("next_before").isNull()).isTrue();
        assertThat(page.at("/items/0/invite_code").equals(next.at("/items/0/invite_code")))
                .isFalse();
        for (var invalid : List.of("limit=0", "limit=101", "before=.", "lang=it", "game=unknown")) {
            error(
                    send(guest, "/rooms?" + invalid, null, null, "Cookie", cookie),
                    422,
                    "INVALID_REQUEST");
        }
    }

    @Test
    @DisplayName("현재 방장만 공개 범위를 바꾸며 커밋한 변경만 알리고 기존 초대를 유지한다")
    void changesPartyVisibility() throws Exception {
        var room = create();
        var owner = tokens.find(room.token()).orElseThrow();
        var code = issueCode(room);
        var other = success(send(guest, room.invite() + "/join", example("invite-join"), null));
        String publish = "{\"visibility\":\"public\"}";
        error(patchRoom(room, "invalid", publish), 401, "ROOM_TOKEN_INVALID");
        error(patchRoom(room, other.required("room_token").asString(), publish), 403, "FORBIDDEN");
        for (var value : List.of("null", "0", "\"unknown\"")) {
            error(
                    patchRoom(room, room.token(), "{\"visibility\":" + value + "}"),
                    422,
                    "INVALID_REQUEST");
        }
        transactions.executeWithoutResult(status -> {
            rooms.update(
                    owner,
                    room.token(),
                    new UpdateRoomRequest(Visibility.PUBLIC, null, null, false, null, null));
            status.setRollbackOnly();
        });
        var unchanged = expect(patchRoom(room, room.token(), "{}"), 200);
        assertThat(unchanged.required("visibility").asString()).isEqualTo("private");
        verify(events, never()).publishRoomUpdated(anyString(), any());
        var changed = expect(patchRoom(room, room.token(), publish), 200);
        assertThat(changed.required("visibility").asString()).isEqualTo("public");
        assertThat(expect(patchRoom(room, room.token(), publish), 200)).isEqualTo(changed);
        verify(events)
                .publishRoomUpdated(
                        eq(room.id()), argThat(r -> r.visibility() == Visibility.PUBLIC));
        expect(patchRoom(room, room.token(), "{\"visibility\":\"private\"}"), 200);
        verify(events, times(2)).publishRoomUpdated(eq(room.id()), any());
        expect(send(guest, room.invite(), null, null), 200);
        expect(send(guest, "/invites/" + code, null, null), 200);
    }

    @Test
    @DisplayName("방장만 게임을 바꾸며, 저장한 뒤에 한 번 알리고 워커가 읽는 게임과 용어집도 함께 바꾼다")
    void changesGame() throws Exception {
        var room = create();
        var other = success(send(guest, room.invite() + "/join", example("invite-join"), null));
        String valorant = "{\"game\":\"valorant\"}";
        error(patchRoom(room, other.required("room_token").asString(), valorant), 403, "FORBIDDEN");
        verify(events, never()).publishRoomUpdated(anyString(), any());

        var changed = expect(patchRoom(room, room.token(), valorant), 200);
        assertThat(changed.required("game").asString()).isEqualTo("valorant");
        assertThat(changed.required("map").isNull()).isTrue();
        assertThat(expect(patchRoom(room, room.token(), valorant), 200)).isEqualTo(changed);
        verify(events).publishRoomUpdated(eq(room.id()), argThat(r -> r.game().equals("valorant")));

        var key = "room:" + room.id() + ":state";
        var state = json.readTree(redis.opsForValue().get(key));
        assertThat(state.required("game").asString()).isEqualTo("valorant");
        assertThat(state.required("glossary_version").asInt()).isEqualTo(2);
        assertThat(state.required("participants").size()).as("통화 중인 사람은 그대로다").isEqualTo(2);

        // 워커가 읽는 값을 바꾸지 못하면 방도 바꾸지 않는다.
        redis.delete(key);
        error(patchRoom(room, room.token(), "{\"game\":\"lol\"}"), 500, "INTERNAL_ERROR");
        redis.opsForValue().set(key, json.writeValueAsString(state));
        assertThat(expect(patchRoom(room, room.token(), "{}"), 200)).isEqualTo(changed);
        verify(events).publishRoomUpdated(anyString(), any());
    }

    @Test
    @DisplayName("앞자리 0도 포함한 여섯 자리 코드를 재발급해도 링크는 유지되고 방장만 코드를 본다")
    void rotatesOnlyTheNumericCode() throws Exception {
        var room = create();
        var owner = tokens.find(room.token()).orElseThrow();
        assertThat(participation.currentInviteCode(owner)).isNull();
        var initial = expect(send(host, room.path(), null, room.token()), 200);
        assertThat(initial.required("invite").required("room_code").isNull()).isTrue();
        issueCode(room);
        // 무작위 발급 결과에 의존하지 않고 첫 자리가 0인 코드의 조회와 만료를 확인한다.
        assertThat(
                        db.update(
                                "UPDATE room_invites SET code = '012345' WHERE room_id = ? AND NOT"
                                        + " is_link",
                                room.id()))
                .isOne();
        assertThat(participation.currentInviteCode(owner)).isEqualTo("012345");
        var preview = expect(send(guest, "/invites/012345", null, null), 200);
        assertThat(preview.required("participants").asInt()).isOne();
        assertThat(preview.required("game").asString()).isEqualTo("pubg");
        assertThat(preview.propertyNames())
                .containsExactlyInAnyOrder(
                        "name", "game", "map", "capacity", "participants", "langs");
        var code = issueCode(room);
        error(send(guest, "/invites/012345", null, null), 410, "INVITE_EXPIRED");
        error(
                send(guest, "/invites/012345/join", example("invite-join"), null),
                410,
                "INVITE_EXPIRED");
        assertThat(expect(send(guest, room.invite(), null, null), 200)).isEqualTo(preview);
        var joined =
                expect(
                        send(guest, "/invites/" + code + "/join", example("invite-join"), null),
                        201);
        var token = joined.required("room_token").asString();
        var participant = joined.required("participant_id").asString();
        assertThat(joined.required("room_id").asString()).isEqualTo(room.id());
        assertThat(participation.isActive(room.id(), participant)).isTrue();
        assertThat(tokens.find(token)).contains(new RoomParticipant(room.id(), participant));
        expect(send(guest, room.path() + "/livekit-token", "", token), 200);
        var detail = expect(send(guest, room.path(), null, token), 200);
        assertThat(detail.has("invite")).isFalse();
        assertThat(detail.required("participants").size()).isEqualTo(2);
        assertThat(detail.required("room")).isEqualTo(initial.required("room"));
        assertThat(detail.required("my_settings").required("speak_lang").asString())
                .isEqualTo("en");
        error(send(guest, room.path() + "/invite-code", "", token), 403, "FORBIDDEN");
        var visitor = new RoomParticipant(room.id(), participant);
        var denied =
                assertThrows(ApiException.class, () -> participation.currentInviteCode(visitor));
        assertThat(denied.errorCode()).isEqualTo(ErrorCode.FORBIDDEN);
        assertThat(participation.currentInviteCode(owner).equals(code)).isTrue();
        var current = expect(send(host, room.path(), null, room.token()), 200).required("invite");
        assertThat(current.required("room_code").asString().equals(code)).isTrue();
        assertThat(
                        current.required("invite_url")
                                .equals(initial.required("invite").required("invite_url")))
                .isTrue();
    }

    @Test
    @DisplayName("같은 게스트의 중복 입장을 거절해도 기존 방 토큰과 마지막 자리는 유지한다")
    void keepsExistingParticipation() throws Exception {
        var room = create();
        error(send(host, room.invite() + "/join", example("invite-join"), null), 403, "FORBIDDEN");
        var detail = expect(send(host, room.path(), null, room.token()), 200);
        assertThat(detail.required("participants").size()).isOne();
        expect(send(guest, room.invite() + "/join", example("invite-join"), null), 201);
    }

    @Test
    @DisplayName("같은 방의 마지막 자리에 링크와 숫자 코드 입장이 겹치면 한 명에게만 토큰을 준다")
    void serializesLastSeat() throws Exception {
        var room = create();
        var numeric = "/invites/" + issueCode(room);
        var start = new CyclicBarrier(2);
        var body = example("invite-join");
        try (var second = browser();
                var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var first =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        return send(guest, room.invite() + "/join", body, null);
                    });
            var other =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        return send(second, numeric + "/join", body, null);
                    });
            var responses = List.of(first.get(), other.get());
            assertThat(responses.stream().map(HttpResponse::statusCode))
                    .containsExactlyInAnyOrder(201, 409);
            for (var response : responses) {
                if (response.statusCode() == 409) {
                    error(response, 409, "ROOM_FULL");
                    assertThat(response.headers().allValues("Set-Cookie").isEmpty()).isTrue();
                } else {
                    assertThat(tokens.find(expect(response, 201).required("room_token").asString()))
                            .isPresent();
                }
            }
        }
        assertThat(
                        expect(send(guest, room.invite(), null, null), 200)
                                .required("participants")
                                .asInt())
                .isEqualTo(2);
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM participants WHERE room_id = ? AND left_at IS"
                                        + " NULL",
                                Integer.class,
                                room.id()))
                .isEqualTo(2);
    }

    private static final String CURRENT = "/room-sessions/current";
    private static final String RESUME = "/room-sessions/resume";

    private ObjectNode resumeRequest(String id, long version, boolean transfer) throws Exception {
        return ((ObjectNode) json.readTree(example("resume")))
                .put("expected_participant_id", id)
                .put("expected_session_version", version)
                .put("confirm_transfer", transfer);
    }

    @Test
    @DisplayName("게스트 쿠키를 새로 만들지 않고 다른 게스트에게 참여 정보나 복귀 토큰을 주지 않는다")
    void isolatesGuestRecovery() throws Exception {
        var room = create();
        var response = send(guest, CURRENT, null, null);
        assertThat(response.headers().allValues("Set-Cookie")).isEmpty();
        assertThat(expect(response, 200))
                .isEqualTo(json.createObjectNode().put("state", "no_session"));
        var body = resumeRequest(room.participant(), 0, false).toString();
        error(send(guest, RESUME, body, null), 403, "FORBIDDEN");
        expect(send(guest, room.invite(), null, null), 200);
        assertThat(expect(send(guest, CURRENT, null, null), 200))
                .isEqualTo(json.createObjectNode().put("state", "none"));
        error(send(guest, RESUME, body, null), 403, "FORBIDDEN");
        assertThat(tokens.find(room.token())).isPresent();
    }

    @Test
    @DisplayName("회원은 만석인 초대에도 원래 로그인 세션에서만 같은 참여자로 복귀한다")
    void bindsRecoveryToMemberSession() throws Exception {
        var id = member().userId();
        var owner = new CurrentUser(CurrentUser.Type.MEMBER, id, null, UUID.randomUUID());
        var other = new CurrentUser(CurrentUser.Type.MEMBER, id, null, UUID.randomUUID());
        var room =
                rooms.create(
                        json.treeToValue(keyed(true), CreateRoomRequest.class), () -> owner, "/i/");
        createdRooms.add(room.roomId());
        doReturn(null).when(presence).liveSid(any());
        var code = room.inviteUrl().substring("/i/".length());
        var path = "/invites/" + code + "/join";
        var joined = success(send(guest, path, example("invite-join"), null));
        var visitor = joined.required("participant_id").asString();
        assertThat(repository.room(room.roomId(), false).orElseThrow().capacity()).isEqualTo(2);
        assertThat(repository.activeCount(room.roomId())).isEqualTo(2);
        var request = new ResumeRoomRequest(room.participantId(), 0, false, code);
        assertThat(assertThrows(ApiException.class, () -> recovery.current(other)).errorCode())
                .isEqualTo(ErrorCode.IN_ROOM_ON_OTHER_DEVICE);
        assertThat(
                        assertThrows(ApiException.class, () -> recovery.resume(other, request))
                                .errorCode())
                .isEqualTo(ErrorCode.IN_ROOM_ON_OTHER_DEVICE);
        assertThat(recovery.current(owner).state()).isEqualTo("ready");
        var result = recovery.resume(owner, request);
        assertThat(result.participantId()).isEqualTo(room.participantId());
        assertThat(tokens.find(room.roomToken())).isEmpty();
        assertThat(tokens.find(result.roomToken()))
                .contains(new RoomParticipant(room.roomId(), room.participantId()));
        assertThat(repository.activeCount(room.roomId())).isEqualTo(2);
        assertThat(participation.isActive(room.roomId(), visitor)).isTrue();
    }

    @Test
    @DisplayName("만석이어도 같은 초대에서 동시 복귀는 한 번만 성공하고 번호와 설정·동의를 유지한다")
    void resumesOnlyOnceWhenFull() throws Exception {
        var room = create();
        var joined = success(send(guest, room.invite() + "/join", example("invite-join"), null));
        var old = joined.required("room_token").asString();
        var me = tokens.find(old).orElseThrow();
        doReturn(null).when(presence).liveSid(me);
        var before = expect(send(guest, room.path(), null, old), 200);
        var current = expect(send(guest, CURRENT, null, null), 200);
        assertThat(current.required("state").asString()).isEqualTo("ready");
        assertThat(current.required("participant_id").asString()).isEqualTo(me.participantId());
        assertThat(current.has("room_token") || current.has("livekit_token")).isFalse();
        var body =
                resumeRequest(
                                me.participantId(),
                                current.required("session_version").asLong(),
                                false)
                        .put("code", repository.activeCode(room.id(), true).orElseThrow())
                        .toString();
        var gate = new CyclicBarrier(2);
        Callable<HttpResponse<String>> submit =
                () -> {
                    gate.await(5, TimeUnit.SECONDS);
                    return send(guest, RESUME, body, null);
                };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(submit);
            var b = pool.submit(submit);
            var results = List.of(a.get(), b.get());
            assertThat(results.stream().map(HttpResponse::statusCode))
                    .containsExactlyInAnyOrder(200, 409);
            var success =
                    results.stream().filter(it -> it.statusCode() == 200).findFirst().orElseThrow();
            var resumed = json.readTree(success.body());
            assertThat(resumed.required("participant_id").asString()).isEqualTo(me.participantId());
            assertThat(resumed.required("room_id").asString()).isEqualTo(room.id());
            assertThat(resumed.required("resume_target").asString()).isEqualTo("room");
            assertThat(resumed.required("livekit_token").asString().isBlank()).isFalse();
            var token = resumed.required("room_token").asString();
            error(send(guest, room.path(), null, old), 401, "ROOM_TOKEN_INVALID");
            var after = expect(send(guest, room.path(), null, token), 200);
            for (var field : List.of("participants", "my_consents", "my_settings")) {
                assertThat(after.required(field)).isEqualTo(before.required(field));
            }
            assertThat(after.required("my_session_version"))
                    .isEqualTo(resumed.required("session_version"));
            verify(events).publishParticipantJoined(eq(room.id()), any(), eq(2));
            assertEntryHistory(room.id(), me.participantId(), 1);
        }
    }

    @Test
    @DisplayName("잘못된 이동 확인·다른 방·만료 초대·동의 누락으로 거절되면 기존 토큰과 버전을 유지한다")
    void rejectsInvalidTransfers() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn(null).when(presence).liveSid(me);
        var body = resumeRequest(room.participant(), 0, false);
        error(
                send(
                        host,
                        RESUME,
                        body.deepCopy().put("confirm_transfer", "false").toString(),
                        null),
                422,
                "INVALID_REQUEST");
        var other = repository.activeCode(independentRoom().id(), true).orElseThrow();
        error(
                send(host, RESUME, body.deepCopy().put("code", other).toString(), null),
                409,
                "ROOM_SESSION_CHANGED");
        var expired = issueCode(room);
        issueCode(room);
        error(
                send(host, RESUME, body.deepCopy().put("code", expired).toString(), null),
                410,
                "INVITE_EXPIRED");
        db.update(
                "UPDATE participants SET ai_processing_consent = false WHERE participant_id = ?",
                room.participant());
        error(send(host, RESUME, body.toString(), null), 422, "CONSENT_REQUIRED");
        var state = repository.recovery(me, false).orElseThrow();
        assertThat(state.version()).isZero();
        assertThat(state.reserved()).isFalse();
        assertThat(tokens.find(room.token())).contains(me);
    }

    @Test
    @DisplayName("살아 있는 탭은 이동 확인이 필요하고 이전 탭의 늦은 응답은 새 복귀 예약을 해제하지 않는다")
    void requiresTransferAndIgnoresOldPong() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn(null).when(presence).liveSid(me);
        var old = RoomTokenService.hash(room.token());
        presence.pong(me, old, "old");
        var current = expect(send(host, CURRENT, null, null), 200);
        assertThat(current.required("state").asString()).isEqualTo("confirm_transfer");
        var body = resumeRequest(room.participant(), 0, false);
        error(send(host, RESUME, body.toString(), null), 409, "ROOM_SESSION_CHANGED");
        assertThat(tokens.find(room.token())).contains(me);
        body.put("confirm_transfer", true);
        var result = expect(send(host, RESUME, body.toString(), null), 200);
        presence.pong(me, old, "old");
        assertThat(presence.closed(me, old, "old")).isFalse();
        assertThat(presence.absent(me)).isFalse();
        assertThat(repository.recovery(me, false).orElseThrow().reserved()).isTrue();
        assertThat(presence.online(me)).isFalse();
        presence.pong(me, RoomTokenService.hash(result.required("room_token").asString()), "new");
        assertThat(repository.recovery(me, false).orElseThrow().reserved()).isFalse();
        assertThat(presence.online(me)).isTrue();
        error(send(host, RESUME, body.toString(), null), 409, "ROOM_SESSION_CHANGED");
    }

    private HttpResponse<String> call(Entry room, String target, long version, String sid)
            throws Exception {
        var body =
                ((ObjectNode) json.readTree(example("call-state")))
                        .put("target", target)
                        .put("expected_session_version", version)
                        .put("participant_sid", sid);
        var path = "/api/v1" + room.path() + "/participants/me/call";
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                        .timeout(Duration.ofSeconds(10))
                        .header("Authorization", "Bearer " + room.token())
                        .header("Content-Type", "application/json")
                        .PUT(HttpRequest.BodyPublishers.ofString(body.toString()))
                        .build();
        return host.send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("실제 연결과 다른 SID는 거절하고 통화만 종료하면 방을 유지하며 늦은 만료 처리를 무시한다")
    void distinguishesCallFromRoomLeave() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn("sid_new").when(presence).liveSid(me);
        error(call(room, "call", 0, "sid_old"), 409, "ROOM_SESSION_CHANGED");
        var connected = expect(call(room, "call", 0, "sid_new"), 200);
        assertThat(connected.required("session_version").asLong()).isOne();
        assertThat(expect(call(room, "call", 1, "sid_new"), 200)).isEqualTo(connected);
        error(call(room, "room", 1, "sid_old"), 409, "ROOM_SESSION_CHANGED");
        var returned = expect(call(room, "room", 1, "sid_new"), 200);
        assertThat(returned.required("target").asString()).isEqualTo("room");
        assertThat(returned.required("session_version").asLong()).isEqualTo(2);
        doReturn(null).when(presence).liveSid(me);
        rooms.leaveExpired(me, 1);
        assertThat(participation.isActive(me.roomId(), me.participantId())).isTrue();
        assertThat(repository.recovery(me, false).orElseThrow().sid()).isNull();
        verify(calls, never()).disconnect(any(), any());
    }

    @Test
    @DisplayName("통화 복귀 후 새 연결을 확정하면 이전 화면의 통화 종료와 뒤늦은 이탈 관찰은 무시한다")
    void restoresCallBeforeDelayedDisconnection() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn("sid_old").when(presence).liveSid(me);
        expect(call(room, "call", 0, "sid_old"), 200);
        doReturn(null).when(presence).liveSid(me);
        closeLastSocket(me, room.token());
        scanner.scan();
        var current = expect(send(host, CURRENT, null, null), 200);
        assertThat(current.required("state").asString()).isEqualTo("reconnecting");
        var version = current.required("session_version").asLong();
        var body = resumeRequest(me.participantId(), version, false).toString();
        var result = expect(send(host, RESUME, body, null), 200);
        assertThat(result.required("resume_target").asString()).isEqualTo("call");
        var next = result.required("session_version").asLong();
        var token = result.required("room_token").asString();
        var resumed = new Entry(room.id(), room.participant(), token, room.invite());
        doReturn("sid_new").when(presence).liveSid(me);
        expect(call(resumed, "call", next, "sid_new"), 200);
        error(call(room, "room", version, "sid_old"), 401, "ROOM_TOKEN_INVALID");

        var active = repository.recovery(me, false).orElseThrow();
        assertThat(active.sid()).isEqualTo("sid_new");
        assertThat(active.deadline()).isNull();
        assertThat(active.reserved()).isFalse();
        doReturn(null).when(presence).liveSid(me);
        scanner.check(new RoomPresenceScanner.Candidate(me, 1, "sid_old", false));
        assertThat(repository.recovery(me, false)).contains(active);
        verify(calls, never()).disconnect(any(), any());
    }

    @Test
    @DisplayName("복귀한 통화의 연결 보고가 실패해도 실제 종료를 확인한 뒤 방에 남는다")
    void staysInRoomAfterFailedCallReport() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn("sid_old").when(presence).liveSid(me);
        expect(call(room, "call", 0, "sid_old"), 200);
        var body = resumeRequest(me.participantId(), 1, true).toString();
        var result = expect(send(host, RESUME, body, null), 200);
        long next = result.required("session_version").asLong();
        var token = result.required("room_token").asString();
        var resumed = new Entry(room.id(), room.participant(), token, room.invite());

        doThrow(new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE)).when(presence).liveSid(me);
        error(call(resumed, "call", next, "sid_new"), 503, "ROOM_SESSION_UNAVAILABLE");
        error(call(resumed, "room", next, "sid_new"), 503, "ROOM_SESSION_UNAVAILABLE");
        doReturn("sid_new").when(presence).liveSid(me);
        error(call(resumed, "room", next, "sid_new"), 409, "ROOM_SESSION_CHANGED");
        doReturn(null).when(presence).liveSid(me);
        // 복귀 예약 후에도 화면 응답이 없는 경우를 재현한다.
        redis.opsForZSet()
                .add(
                        "room:" + room.id() + ":presence:" + room.participant(),
                        "observed_from_ms",
                        0);
        scanner.scan();
        var waiting = repository.recovery(me, false).orElseThrow();
        assertThat(waiting.sid()).isEqualTo("sid_old");
        assertThat(waiting.deadline()).isNotNull();
        error(call(room, "room", next, "sid_new"), 401, "ROOM_TOKEN_INVALID");
        error(call(resumed, "room", next - 1, "sid_new"), 409, "ROOM_SESSION_CHANGED");
        var returned = expect(call(resumed, "room", next, "sid_new"), 200);
        assertThat(returned.required("target").asString()).isEqualTo("room");
        assertThat(returned.required("session_version").asLong()).isEqualTo(next + 1);
        var state = repository.recovery(me, false).orElseThrow();
        assertThat(state.sid()).isNull();
        assertThat(state.deadline()).isNull();
        assertThat(state.reserved()).isFalse();
        presence.pong(me, RoomTokenService.hash(token), "new");
        scanner.check(new RoomPresenceScanner.Candidate(me, next, "sid_old", true));
        assertThat(repository.recovery(me, false)).contains(state);
        verify(calls, never()).disconnect(any(), any());
    }

    @Test
    @DisplayName("복귀 예약 롤백이나 통화 조회 장애가 발생해도 이전 참여와 토큰을 유지한다")
    void protectsSessionOnRecoveryFailure() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        var before = repository.recovery(me, false);
        transactions.executeWithoutResult(status -> {
            repository.reserve(me, 0);
            assertThat(repository.recovery(me, false).orElseThrow().reserved()).isTrue();
            status.setRollbackOnly();
        });
        doThrow(new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE)).when(presence).liveSid(me);
        var body = resumeRequest(me.participantId(), 0, false).toString();
        error(send(host, CURRENT, null, null), 503, "ROOM_SESSION_UNAVAILABLE");
        error(send(host, RESUME, body, null), 503, "ROOM_SESSION_UNAVAILABLE");
        error(call(room, "call", 0, "sid_new"), 503, "ROOM_SESSION_UNAVAILABLE");
        assertThat(repository.recovery(me, false)).isEqualTo(before);
        assertThat(tokens.find(room.token())).contains(me);
        verify(calls, never()).disconnect(any(), any());
    }

    @Test
    @DisplayName("소켓 응답 없이 복귀 예약만 반복하면 최초 유예는 유지하고 퇴장 확정만 예약 종료까지 미룬다")
    void observesAbsenceDuringRepeatedReservations() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn(null).when(presence).liveSid(me);
        var key = "room:" + room.id() + ":presence:" + room.participant();
        var body = resumeRequest(me.participantId(), 0, false);
        expect(send(host, RESUME, body.toString(), null), 200);
        scanner.scan();
        var observed = redis.opsForZSet().score(key, "observed_from_ms");
        assertThat(observed).isNotNull();
        assertThat(repository.recovery(me, false).orElseThrow().deadline()).isNull();

        // 시계를 기다리지 않고 관찰 기간과 첫 예약이 지난 상태를 재현한다.
        redis.opsForZSet().add(key, "observed_from_ms", observed - 60000);
        var endReservation =
                "UPDATE participants SET resume_until = clock_timestamp() - interval '1 second' WHERE participant_id = ?";
        db.update(endReservation, room.participant());
        body.put("expected_session_version", 1);
        var second = expect(send(host, RESUME, body.toString(), null), 200);
        scanner.scan();
        var waiting = repository.recovery(me, false).orElseThrow();
        assertThat(waiting.deadline()).isNotNull();
        assertThat(waiting.reserved()).isTrue();
        assertThat(waiting.version()).isEqualTo(second.required("session_version").asLong());
        assertThat(waiting.sid()).isNull();
        var token = second.required("room_token").asString();
        var resumed = new Entry(room.id(), room.participant(), token, room.invite());
        expect(call(resumed, "room", waiting.version(), "sid_old"), 200);
        assertThat(repository.recovery(me, false)).contains(waiting);

        db.update(endReservation, room.participant());
        body.put("expected_session_version", waiting.version());
        var third = expect(send(host, RESUME, body.toString(), null), 200);
        scanner.scan();
        assertThat(repository.recovery(me, false).orElseThrow().deadline())
                .isEqualTo(waiting.deadline());
        db.update(
                "UPDATE participants SET reconnect_deadline_at = clock_timestamp() - interval '1 second' WHERE participant_id = ?",
                room.participant());
        scanner.scan();
        assertThat(repository.recovery(me, false).orElseThrow().expired()).isTrue();
        verify(calls, never()).disconnect(any(), any());
        db.update(endReservation, room.participant());
        scanner.scan();
        assertThat(repository.room(room.id(), false)).isEmpty();
        assertThat(tokens.find(third.required("room_token").asString())).isEmpty();
        verify(calls).disconnect(room.id(), room.participant());
    }

    @Test
    @DisplayName("이전 통화 SID가 남아도 소켓이 살아 있거나 응답 관찰 중에는 퇴장 유예를 시작하지 않는다")
    void keepsSeatWhenOnlyCallDrops() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn("sid_current").when(presence).liveSid(me);
        expect(call(room, "call", 0, "sid_current"), 200);
        var hash = RoomTokenService.hash(room.token());
        presence.pong(me, hash, "active");
        doReturn(null).when(presence).liveSid(me);
        scanner.scan();
        assertThat(repository.recovery(me, false).orElseThrow().deadline()).isNull();

        // Redis 키 유실은 마지막 소켓 종료 통지가 아니다. 관찰을 다시 시작한다.
        presence.clear(me);
        scanner.scan();
        assertThat(repository.recovery(me, false).orElseThrow().deadline()).isNull();
        assertThat(presence.absent(me)).isFalse();
        verify(calls, never()).disconnect(any(), any());
    }

    private void closeLastSocket(RoomParticipant me, String token) {
        var hash = RoomTokenService.hash(token);
        presence.pong(me, hash, "last");
        assertThat(presence.closed(me, hash, "last")).isTrue();
    }

    @Test
    @DisplayName("마지막 소켓과 통화가 모두 끊겨야 유예를 시작하고 새 응답이 오면 이전 만료 처리를 무시한다")
    void rechecksBothConnectionsOnDisconnect() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        var hash = RoomTokenService.hash(room.token());
        doReturn("sid_current").when(presence).liveSid(me);
        expect(call(room, "call", 0, "sid_current"), 200);
        presence.pong(me, hash, "a");
        presence.pong(me, hash, "b");
        assertThat(presence.closed(me, hash, "a")).isFalse();
        assertThat(presence.online(me)).isTrue();
        assertThat(presence.closed(me, hash, "b")).isTrue();
        assertThat(presence.closed(me, hash, "b")).isFalse();
        scanner.scan();
        assertThat(repository.recovery(me, false).orElseThrow().deadline()).isNull();

        doReturn(null).when(presence).liveSid(me);
        scanner.onDisconnected(me);
        scanner.onDisconnected(me);
        await().atMost(5, TimeUnit.SECONDS)
                .until(() -> repository.recovery(me, false).orElseThrow().deadline() != null);
        var waiting = repository.recovery(me, false).orElseThrow();
        scanner.scan();
        assertThat(repository.recovery(me, false)).contains(waiting);

        presence.pong(me, hash, "back");
        assertThat(repository.recovery(me, false).orElseThrow().deadline()).isNull();
        scanner.check(
                new RoomPresenceScanner.Candidate(me, waiting.version(), "sid_current", true));
        assertThat(participation.isActive(room.id(), room.participant())).isTrue();
        verify(calls, never()).disconnect(any(), any());
    }

    @Test
    @DisplayName("통화 이탈 유예는 한 번만 시작하고 만료 뒤 조회 실패 시 유지하다 부재가 확인되면 정리한다")
    void rechecksPresenceAfterGrace() throws Exception {
        var room = create();
        var me = tokens.find(room.token()).orElseThrow();
        doReturn("sid_current").when(presence).liveSid(me);
        expect(call(room, "call", 0, "sid_current"), 200);
        doReturn(null).when(presence).liveSid(me);
        closeLastSocket(me, room.token());
        scanner.scan();
        var waiting = repository.recovery(me, false).orElseThrow();
        assertThat(waiting.version()).isEqualTo(2);
        assertThat(waiting.deadline()).isNotNull();
        assertThat(
                        db.queryForObject(
                                "SELECT extract(epoch FROM reconnect_deadline_at - clock_timestamp()) FROM participants WHERE participant_id = ?",
                                Double.class,
                                room.participant()))
                .isBetween(50.0, 60.1);
        scanner.scan();
        assertThat(repository.recovery(me, false)).contains(waiting);
        db.update(
                "UPDATE participants SET reconnect_deadline_at = clock_timestamp() - interval '1 second' WHERE participant_id = ?",
                room.participant());
        doThrow(new ApiException(ErrorCode.ROOM_SESSION_UNAVAILABLE)).when(presence).liveSid(me);
        scanner.scan();
        assertThat(repository.recovery(me, false).orElseThrow().expired()).isTrue();
        verify(calls, never()).disconnect(any(), any());
        doReturn(null).when(presence).liveSid(me);
        scanner.scan();
        scanner.scan();
        assertThat(repository.room(me.roomId(), false)).isEmpty();
        assertThat(tokens.find(room.token())).isEmpty();
        assertThat(redis.hasKey("room:" + room.id() + ":state")).isFalse();
        verify(calls).disconnect(me.roomId(), me.participantId());
    }

    private HttpResponse<String> leave(Entry room, String token) throws Exception {
        return remove(room, token, "me");
    }

    private HttpResponse<String> remove(Entry room, String token, String participant)
            throws Exception {
        var uri =
                "http://localhost:"
                        + port
                        + "/api/v1"
                        + room.path()
                        + "/participants/"
                        + participant;
        var request = HttpRequest.newBuilder(URI.create(uri)).timeout(Duration.ofSeconds(10));
        if (token != null) request.header("Authorization", "Bearer " + token);
        return host.send(request.DELETE().build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("방장만 같은 방의 다른 참여자를 내보내며 거절된 요청은 참여·초대·통화를 유지한다")
    void rejectsInvalidRemovals() throws Exception {
        var room = create();
        var number = issueCode(room);
        var visitor = success(send(guest, room.invite() + "/join", example("invite-join"), null));
        var id = visitor.required("participant_id").asString();
        var token = visitor.required("room_token").asString();
        var other = independentRoom();
        error(remove(room, null, id), 401, "ROOM_TOKEN_INVALID");
        error(remove(room, other.token(), id), 403, "FORBIDDEN");
        error(remove(room, token, room.participant()), 403, "FORBIDDEN");
        error(remove(room, room.token(), room.participant()), 403, "FORBIDDEN");
        error(remove(room, room.token(), other.participant()), 404, "NOT_FOUND");
        error(remove(room, room.token(), "p_missing"), 404, "NOT_FOUND");
        assertThat(tokens.find(token)).contains(new RoomParticipant(room.id(), id));
        assertThat(repository.activeCount(room.id())).isEqualTo(2);
        expect(send(guest, room.invite(), null, null), 200);
        expect(send(guest, "/invites/" + number, null, null), 200);
        verify(calls, never()).disconnect(eq(room.id()), any());
        verify(events, never()).publishParticipantLeft(eq(room.id()), any(), anyInt(), any());
    }

    @Test
    @DisplayName("내보낸 계정은 같은 방에 재입장할 수 없지만 게스트는 기존 링크와 숫자 코드를 쓸 수 있다")
    void blocksRemovedAccountInSameParty() throws Exception {
        var room = create();
        var numeric = "/invites/" + issueCode(room);
        expect(patchRoom(room, room.token(), "{\"visibility\":\"public\"}"), 200);
        var user = member();
        var cookie = memberCookie(sessions, user.userId());
        var link = "/invites/" + search(cookie, "").at("/items/0/invite_code").asString();
        var body = example("invite-join");
        expect(send(guest, link, null, null, "Cookie", cookie), 200);
        var first = success(send(guest, link + "/join", body, null, "Cookie", cookie));
        assertThat(leave(room, first.required("room_token").asString()).statusCode())
                .isEqualTo(204);
        var keyedBody = keyed(false).toString();
        var retryPath = room.invite() + "/join";
        var target = success(send(guest, retryPath, keyedBody, null, "Cookie", cookie));
        var id = target.required("participant_id").asString();
        var result = remove(room, room.token(), id);
        assertThat(result.statusCode()).isEqualTo(204);
        assertThat(result.body()).isEmpty();
        assertThat(tokens.find(target.required("room_token").asString())).isEmpty();
        var denied = "ROOM_REENTRY_DENIED";
        error(send(guest, retryPath, keyedBody, null, "Cookie", cookie), 403, denied);
        var next = memberCookie(sessions, user.userId());
        var other = memberCookie(sessions, member().userId());
        for (var path : List.of(link, numeric)) {
            error(send(guest, path, null, null, "Cookie", cookie), 403, denied);
            error(send(guest, path, null, null, "Cookie", next), 403, denied);
            expect(send(guest, path, null, null, "Cookie", other), 200);
            error(send(guest, path + "/join", body, null, "Cookie", next), 403, denied);
        }
        // 회원 세션이 없으면 같은 사람이 보낸 요청인지 구별할 수 없다.
        try (var signedOut = browser()) {
            expect(send(signedOut, link, null, null), 200);
            var joined = success(send(signedOut, link + "/join", body, null));
            assertThat(leave(room, joined.required("room_token").asString()).statusCode())
                    .isEqualTo(204);
        }
        try (var newcomer = browser()) {
            success(send(newcomer, numeric + "/join", body, null));
            error(send(guest, numeric, null, null, "Cookie", next), 403, denied);
            expect(send(guest, numeric, null, null, "Cookie", other), 200);
            error(send(guest, retryPath, body, null, "Cookie", next), 403, denied);
        }
        var another = independentRoom();
        success(send(guest, another.invite() + "/join", body, null, "Cookie", next));
    }

    @Test
    @DisplayName("게스트 내보내기를 롤백하면 이전 초대와 토큰이 유지되고 통화 종료와 퇴장 알림이 없다")
    void rollsBackGuestRemoval() throws Exception {
        var room = create();
        var owner = tokens.find(room.token()).orElseThrow();
        var number = issueCode(room);
        var visitor = success(send(guest, room.invite() + "/join", example("invite-join"), null));
        var id = visitor.required("participant_id").asString();
        var token = visitor.required("room_token").asString();
        transactions.executeWithoutResult(status -> {
            rooms.removeParticipant(owner, room.token(), id);
            assertThat(participation.isActive(room.id(), id)).isFalse();
            assertThat(number.equals(participation.currentInviteCode(owner))).isFalse();
            status.setRollbackOnly();
        });
        assertThat(participation.isActive(room.id(), id)).isTrue();
        assertThat(tokens.find(token)).contains(new RoomParticipant(room.id(), id));
        expect(send(guest, room.invite(), null, null), 200);
        expect(send(guest, "/invites/" + number, null, null), 200);
        verify(calls, never()).disconnect(room.id(), id);
        verify(events, never()).publishParticipantLeft(eq(room.id()), eq(id), anyInt(), any());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    @DisplayName("동시 내보내기는 한 번만 확정하고 게스트가 쓴 링크와 발급된 숫자 초대만 교체한다")
    void rotatesGuestInvitesOnce(boolean issued) throws Exception {
        var room = create();
        var owner = tokens.find(room.token()).orElseThrow();
        var number = issued ? issueCode(room) : null;
        var body = example("invite-join");
        var visitor = success(send(guest, room.invite() + "/join", body, null));
        var id = visitor.required("participant_id").asString();
        var token = visitor.required("room_token").asString();
        var barrier = new CyclicBarrier(2);
        Callable<HttpResponse<String>> attempt =
                () -> {
                    barrier.await(5, TimeUnit.SECONDS);
                    return remove(room, room.token(), id);
                };
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(attempt);
            var second = pool.submit(attempt);
            var results = List.of(first.get(), second.get());
            assertThat(results.stream().map(HttpResponse::statusCode))
                    .containsExactlyInAnyOrder(204, 404);
            for (var result : results) {
                if (result.statusCode() == 404) error(result, 404, "NOT_FOUND");
            }
        }
        verify(calls).disconnect(room.id(), id);
        verify(events).publishParticipantLeft(room.id(), id, 1, ParticipantLeaveReason.REMOVED);
        error(send(guest, room.path() + "/livekit-token", "", token), 401, "ROOM_TOKEN_INVALID");
        error(send(guest, room.invite() + "/join", body, null), 410, "INVITE_EXPIRED");
        var detail = expect(send(host, room.path(), null, room.token()), 200);
        assertThat(detail.required("participants").size()).isOne();
        var link = URI.create(detail.at("/invite/invite_url").asString()).getPath().substring(3);
        if (issued) {
            error(send(guest, "/invites/" + number + "/join", body, null), 410, "INVITE_EXPIRED");
            var next = detail.at("/invite/room_code").asString();
            assertThat(next.matches("[0-9]{6}")).isTrue();
            assertThat(next.equals(participation.currentInviteCode(owner))).isTrue();
            expect(send(guest, "/invites/" + next, null, null), 200);
        } else {
            assertThat(detail.at("/invite/room_code").isNull()).isTrue();
            assertThat(participation.currentInviteCode(owner)).isNull();
        }
        var again = success(send(guest, "/invites/" + link + "/join", body, null));
        assertThat(again.required("participant_id").asString()).isNotEqualTo(id);
    }

    @Test
    @DisplayName("퇴장을 취소하면 방과 연결이 유지되고 예전 토큰의 지연 요청으로 새 연결을 끊지 않는다")
    void preservesSessionOnRollbackOrTokenReplacement() throws Exception {
        var room = create();
        var key = "room:" + room.id() + ":state";
        var before = redis.opsForValue().get(key);
        var caller = tokens.find(room.token()).orElseThrow();
        transactions.executeWithoutResult(status -> {
            rooms.leave(caller, room.token());
            assertThat(participation.isActive(room.id(), room.participant())).isFalse();
            status.setRollbackOnly();
        });

        assertThat(participation.isActive(room.id(), room.participant())).isTrue();
        assertThat(tokens.find(room.token())).contains(caller);
        assertThat(redis.opsForValue().get(key)).isEqualTo(before);
        error(leave(room, null), 401, "ROOM_TOKEN_INVALID");
        error(leave(independentRoom(), room.token()), 403, "FORBIDDEN");

        var next = tokens.issueTokens(room.id(), room.participant());
        var denied = assertThrows(ApiException.class, () -> rooms.leave(caller, room.token()));
        assertThat(denied.errorCode()).isEqualTo(ErrorCode.ROOM_TOKEN_INVALID);
        expect(send(host, room.path(), null, next.roomToken()), 200);
        verify(calls, never()).disconnect(any(), any());
        verify(events, never()).publishParticipantLeft(any(), any(), anyInt(), any());
    }

    @Test
    @DisplayName("같은 게스트가 동시에 나가도 한 번만 퇴장하고 같은 초대로 새 참여자가 될 수 있다")
    void freesOneSeatOnce() throws Exception {
        var room = create();
        var path = room.invite() + "/join";
        var joined = success(send(guest, path, example("invite-join"), null));
        var token = joined.required("room_token").asString();
        var id = joined.required("participant_id").asString();
        var barrier = new CyclicBarrier(2);
        Callable<Integer> attempt =
                () -> {
                    barrier.await(5, TimeUnit.SECONDS);
                    return leave(room, token).statusCode();
                };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(attempt);
            var second = pool.submit(attempt);
            var statuses = List.of(first.get(), second.get());
            assertThat(statuses).containsOnlyOnce(204).containsAnyOf(401, 403);
        }
        verify(calls).disconnect(room.id(), id);
        verify(events).publishParticipantLeft(room.id(), id, 1, ParticipantLeaveReason.LEFT);
        verify(events, never()).publishRoomUpdated(any(), any());
        error(send(guest, room.path() + "/livekit-token", "", token), 401, "ROOM_TOKEN_INVALID");
        assertThat(
                        db.queryForObject(
                                "SELECT left_at IS NOT NULL FROM participants WHERE participant_id = ?",
                                Boolean.class,
                                id))
                .isTrue();
        var state = json.readTree(redis.opsForValue().get("room:" + room.id() + ":state"));
        assertThat(state.required("participants").size()).isOne();
        assertThat(state.at("/participants/0/participant_id").asString())
                .isEqualTo(room.participant());
        var again = success(send(guest, path, example("invite-join"), null));
        assertThat(again.required("participant_id").asString()).isNotEqualTo(id);
    }

    @Test
    @DisplayName("먼저 입장한 회원부터 승계하고 회원이 없으면 게스트에게 초대 관리 권한을 넘긴다")
    void promotesMembersThenGuest() throws Exception {
        var room = create();
        db.update("UPDATE rooms SET capacity = 4 WHERE room_id = ?", room.id());
        var link = repository.activeCode(room.id(), true).orElseThrow();
        var visitor = success(send(guest, room.invite() + "/join", example("invite-join"), null));
        var first = member();
        var second = member();
        var a =
                rooms.join(
                        link,
                        json.treeToValue(keyed(false), JoinByInviteRequest.class),
                        allowNewGuest -> first);
        var b =
                rooms.join(
                        link,
                        json.treeToValue(keyed(false), JoinByInviteRequest.class),
                        allowNewGuest -> second);
        var current = room.token();
        for (var successor :
                List.of(a.roomToken(), b.roomToken(), visitor.required("room_token").asString())) {
            var departed = tokens.find(current).orElseThrow();
            var next = tokens.find(successor).orElseThrow();
            var response = leave(room, current);
            assertThat(response.statusCode()).isEqualTo(204);
            assertThat(response.body()).isEmpty();
            assertThat(tokens.find(current)).isEmpty();
            var detail = expect(send(host, room.path(), null, successor), 200);
            assertThat(detail.at("/room/host_participant_id").asString())
                    .isEqualTo(next.participantId());
            assertThat(detail.has("invite")).isTrue();
            var order = inOrder(events);
            order.verify(events)
                    .publishParticipantLeft(
                            room.id(),
                            departed.participantId(),
                            detail.required("participants").size(),
                            ParticipantLeaveReason.LEFT);
            order.verify(events)
                    .publishRoomUpdated(
                            room.id(),
                            json.treeToValue(detail.required("room"), RoomResponse.class));
            current = successor;
        }
    }

    @Test
    @DisplayName("입장 응답을 잃고 그사이 방장을 승계해도 같은 요청은 같은 참여자의 토큰만 교체한다")
    void retriesJoinAfterBecomingHost() throws Exception {
        var room = create();
        expect(send(guest, room.invite(), null, null), 200);
        var path = room.invite() + "/join";
        var body = keyed(false).toString();
        var first = success(send(guest, path, body, null));
        assertThat(leave(room, room.token()).statusCode()).isEqualTo(204);
        var retry = success(send(guest, path, body, null));
        sameEntry(first, retry, false);
        assertThat(tokens.find(first.required("room_token").asString())).isEmpty();
        var token = retry.required("room_token").asString();
        var detail = expect(send(guest, room.path(), null, token), 200);
        assertThat(detail.at("/room/host_participant_id"))
                .isEqualTo(first.required("participant_id"));
        assertThat(detail.required("participants").size()).isOne();
        assertThat(detail.has("invite")).isTrue();
        verify(events).publishParticipantJoined(eq(room.id()), any(), eq(2));
    }

    @Test
    @DisplayName("마지막 퇴장은 임시 방의 용어·참여자·상태를 지우고 링크와 숫자 초대를 모두 만료시킨다")
    void removesEmptyParty() throws Exception {
        var room = create();
        var code = issueCode(room);
        db.update(
                """
                INSERT INTO room_terms (room_id, source_text, source_lang, translations, created_by)
                VALUES (?, '테스트', 'ko', '{"en":"test"}', ?)
                """,
                room.id(),
                room.participant());
        var prefix = "room:" + room.id();
        assertThat(redis.hasKey(prefix + ":state")).isTrue();
        assertThat(redis.hasKey(prefix + ":glossary:v1")).isTrue();
        assertThat(leave(room, room.token()).statusCode()).isEqualTo(204);
        verify(calls).disconnect(room.id(), room.participant());
        verify(events)
                .publishParticipantLeft(
                        room.id(), room.participant(), 0, ParticipantLeaveReason.LEFT);
        verify(events, never()).publishRoomUpdated(any(), any());
        assertThat(repository.room(room.id(), false)).isEmpty();
        assertThat(redis.hasKey(prefix + ":state")).isFalse();
        assertThat(redis.hasKey(prefix + ":glossary:v1")).isFalse();
        for (var path : List.of(room.invite(), "/invites/" + code)) {
            error(send(guest, path, null, null), 410, "INVITE_EXPIRED");
            error(send(guest, path + "/join", example("invite-join"), null), 410, "INVITE_EXPIRED");
        }
        error(leave(room, room.token()), 401, "ROOM_TOKEN_INVALID");
    }

    @Test
    @DisplayName("필수 동의를 거절했거나 초대가 잘못됐거나 방이 종료되면 토큰을 발급하지 않는다")
    void rejectsInvalidInvitesAndMissingConsent() throws Exception {
        var body = example("invite-join");
        var denied = (ObjectNode) json.readTree(body);
        denied.withObjectProperty("consents").put("ai_processing", false);
        var invalid = json.writeValueAsString(denied);
        var tooSmall = (ObjectNode) json.readTree(example("create"));
        tooSmall.put("capacity", 1);
        error(send(guest, "/invites/unknown", null, null), 404, "INVITE_NOT_FOUND");
        error(send(guest, "/invites/unknown/join", body, null), 404, "INVITE_NOT_FOUND");
        error(
                send(host, "/rooms", json.writeValueAsString(tooSmall), null),
                422,
                "INVALID_REQUEST");
        var room = create();
        error(send(guest, room.invite() + "/join", invalid, null), 422, "CONSENT_REQUIRED");
        error(send(guest, room.path(), null, null), 401, "ROOM_TOKEN_INVALID");
        assertThat(
                        expect(send(guest, room.invite(), null, null), 200)
                                .required("participants")
                                .asInt())
                .isOne();
        db.update(
                "UPDATE participants SET left_at = CURRENT_TIMESTAMP WHERE room_id = ?", room.id());
        error(send(guest, room.invite(), null, null), 410, "INVITE_EXPIRED");
        error(send(guest, room.invite() + "/join", body, null), 410, "INVITE_EXPIRED");
    }

    @Test
    @DisplayName("채널마다 한 방을 공유하고 모집 중지와 마지막 퇴장을 구분한다")
    void voiceChannelRecruitment() throws Exception {
        var owner = member();
        var player = member();
        var hostCookie = memberCookie(sessions, owner.userId());
        var peerCookie = memberCookie(sessions, player.userId());
        var server =
                expect(
                                send(
                                        host,
                                        "/servers",
                                        "{\"name\":\"클랜\",\"template\":\"friends\"}",
                                        null,
                                        "Cookie",
                                        hostCookie),
                                201)
                        .required("server_id")
                        .asString();
        voiceServers.add(server);
        var id =
                db.queryForObject(
                        "SELECT channel_id FROM channels WHERE server_id=? AND type='voice'",
                        String.class,
                        server);
        var path = "/channels/" + id + "/join";
        // 요청에 담긴 이름이 아니라 그 서버에서 보이는 이름으로 입장한다.
        db.update("UPDATE users SET nickname='여름' WHERE user_id=?", owner.userId());
        var body =
                Files.readString(Path.of("../contracts/server/voice-join.request.json"))
                        .replace("여름", "다른 이름");
        error(send(guest, path, body, null, "Cookie", peerCookie), 403, "FORBIDDEN");
        db.update(
                "INSERT INTO server_members(server_id,user_id) VALUES (?,?)",
                server,
                player.userId());
        error(
                send(guest, path, body.replace("true", "false"), null, "Cookie", peerCookie),
                422,
                "CONSENT_REQUIRED");
        var joined = expect(send(host, path, body, null, "Cookie", hostCookie), 201);
        var room =
                new Entry(
                        joined.required("room_id").asString(),
                        joined.required("participant_id").asString(),
                        joined.required("room_token").asString(),
                        "");
        createdRooms.add(room.id());
        var detail = expect(send(host, room.path(), null, room.token()), 200);
        assertThat(detail.has("invite")).isFalse();
        assertThat(detail.at("/room/voice_channel/channel_id").asString()).isEqualTo(id);
        assertThat(detail.at("/room/capacity").isNull()).isTrue();
        assertThat(detail.at("/room/game").asString()).isEqualTo("voice");
        error(send(host, room.path() + "/invite-code", "", room.token()), 403, "FORBIDDEN");
        error(patchRoom(room, room.token(), "{\"visibility\":\"public\"}"), 403, "FORBIDDEN");
        // 통화에서 쓰는 게임은 모집과 따로 바꾼다. 바꿔도 서버 음성방으로 남는다.
        var changed = expect(patchRoom(room, room.token(), "{\"game\":\"valorant\"}"), 200);
        assertThat(changed.required("game").asString()).isEqualTo("valorant");
        assertThat(changed.at("/voice_channel/channel_id").asString()).isEqualTo(id);
        error(
                patchRoom(room, room.token(), "{\"recruitment_title\":\"듀오\",\"game\":\"pubg\"}"),
                422,
                "INVALID_REQUEST");
        String recruit = example("recruitment");
        String close = "{\"recruitment_title\":\"\"}";
        expect(patchRoom(room, room.token(), recruit), 200);
        assertThat(search(peerCookie, "").required("items").size()).isZero();
        db.update("UPDATE participants SET livekit_sid='live-1' WHERE room_id=?", room.id());
        var channels =
                expect(send(guest, "/servers/" + server, null, null, "Cookie", peerCookie), 200)
                        .required("channels");
        var fixture =
                json.readTree(Path.of("../contracts/server/voice-active.response.json").toFile())
                        .required("voice_room");
        for (var channel : channels)
            if (channel.get("channel_id").asString().equals(id)) {
                var summary = channel.required("voice_room");
                assertThat(summary.propertyNames()).isEqualTo(fixture.propertyNames());
                assertThat(summary.required("capacity").isNull()).isTrue();
                assertThat(summary.required("reentry_denied").asBoolean()).isFalse();
                assertThat(summary.required("game").asString()).isEqualTo("pubg");
                assertThat(summary.required("voice_participants"))
                        .isEqualTo(fixture.required("voice_participants"));
                assertThat(summary.required("recruitment_title").asString()).isEqualTo("랭크 듀오");
            }
        var fromPost =
                body.replaceFirst(
                        "\\{",
                        "{\"expected_room_id\":\"" + room.id() + "\",\"from_recruitment\":true,");
        expect(patchRoom(room, room.token(), close), 200);
        error(send(guest, path, fromPost, null, "Cookie", peerCookie), 409, "ROOM_SESSION_CHANGED");
        expect(patchRoom(room, room.token(), recruit), 200);
        var peer = expect(send(guest, path, fromPost, null, "Cookie", peerCookie), 201);
        assertThat(peer.required("room_id").asString()).isEqualTo(room.id());
        var token = peer.required("room_token").asString();
        error(patchRoom(room, token, close), 403, "FORBIDDEN");
        // 임시방 최대 정원을 넘겨도 서버 음성방의 입장과 모집은 계속된다.
        var extra = new java.util.ArrayList<String>();
        for (int i = 0; i < RoomLimits.MAX_CAPACITY - 1; i++) {
            var person = member();
            db.update(
                    "INSERT INTO server_members(server_id,user_id) VALUES (?,?)",
                    server,
                    person.userId());
            var accepted =
                    expect(
                            send(
                                    guest,
                                    path,
                                    fromPost,
                                    null,
                                    "Cookie",
                                    memberCookie(sessions, person.userId())),
                            201);
            assertThat(accepted.required("room_id").asString()).isEqualTo(room.id());
            extra.add(accepted.required("room_token").asString());
        }
        assertThat(
                        expect(send(host, room.path(), null, room.token()), 200)
                                .required("participants")
                                .size())
                .isEqualTo(RoomLimits.MAX_CAPACITY + 1);
        expect(patchRoom(room, room.token(), recruit), 200);
        for (var t : extra) assertThat(leave(room, t).statusCode()).isEqualTo(204);
        // 내보낸 회원의 서버 상세에만 재입장 제한을 표시한다. 입장 API도 다시 거절한다.
        var removed = member();
        var removedCookie = memberCookie(sessions, removed.userId());
        db.update(
                "INSERT INTO server_members(server_id,user_id) VALUES (?,?)",
                server,
                removed.userId());
        var removedEntry = expect(send(guest, path, fromPost, null, "Cookie", removedCookie), 201);
        assertThat(
                        remove(
                                        room,
                                        room.token(),
                                        removedEntry.required("participant_id").asString())
                                .statusCode())
                .isEqualTo(204);
        var removedChannels =
                expect(send(guest, "/servers/" + server, null, null, "Cookie", removedCookie), 200)
                        .required("channels");
        for (var channel : removedChannels)
            if (channel.required("channel_id").asString().equals(id)) {
                var summary = channel.required("voice_room");
                assertThat(summary.required("reentry_denied").asBoolean()).isTrue();
                assertThat(summary.required("voice_participants").isEmpty()).isTrue();
                assertThat(summary.required("recruitment_title").isNull()).isTrue();
            }
        error(
                send(guest, path, fromPost, null, "Cookie", removedCookie),
                403,
                "ROOM_REENTRY_DENIED");

        expect(patchRoom(room, room.token(), close), 200);
        assertThat(
                        expect(send(guest, room.path(), null, token), 200)
                                .required("participants")
                                .size())
                .isEqualTo(2);
        assertThat(leave(room, room.token()).statusCode()).isEqualTo(204);
        expect(patchRoom(room, token, recruit), 200);
        assertThat(leave(room, token).statusCode()).isEqualTo(204);
        error(send(guest, path, fromPost, null, "Cookie", peerCookie), 409, "ROOM_SESSION_CHANGED");
        assertThat(
                        db.queryForObject(
                                "SELECT count(*) FROM rooms WHERE voice_channel_id=?",
                                Integer.class,
                                id))
                .isZero();
    }
}
