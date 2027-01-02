package com.pingpong.api.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.room.ChannelCalls;
import com.pingpong.api.room.RoomResponse;
import com.pingpong.api.websocket.ParticipantLeaveReason;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.io.File;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.StreamSupport;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 서버 s_105p에서 주인 말고는 운영진 역할이 있는 민재만 비공개 채널을 본다.
 *
 * <p>하늘은 채널 관리 권한이 있지만 비공개 채널은 볼 수 없고, 이웃은 아무 역할도 없다.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "livekit.url=${PP105_LIVEKIT_URL:http://127.0.0.1:1}",
            "pingpong.room.presence-interval=1h",
            "pingpong.channel-permissions.enabled=true",
            "server.address=127.0.0.1",
            "spring.web.resources.static-locations=file:../frontend/dist/"
        })
@Import(TestcontainersConfiguration.class)
class PrivateChannelTests {
    private static final String SERVER = "s_105p";
    private static final String TEXT = "c_105_text";
    private static final String VOICE = "c_105_voice";
    private static final String OPEN = "c_105_open";

    @LocalServerPort int port;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;
    @Autowired SessionRepository<?> sessions;
    @Autowired JsonMapper json;
    @Autowired ChannelCalls calls;
    @Autowired ChannelAccess access;
    @Autowired ServerService servers;
    @MockitoSpyBean RoomEventPublisher events;
    private final HttpClient http = HttpClient.newHttpClient();
    private final List<String> logins = new ArrayList<>();
    private String owner, minjae, haneul, neighbor;

    @BeforeEach
    void setup() {
        tx.executeWithoutResult(status -> {
            run(
                    """
                    INSERT INTO users(user_id,nickname,tag) VALUES ('u_105_owner','주인','0501'),
                        ('u_105_minjae','민재','0502'),('u_105_haneul','하늘','0503'),('u_105_near','이웃','0504')
                    """);
            run(
                    "INSERT INTO servers(server_id,name,owner_user_id) VALUES ('s_105p','새벽','u_105_owner')");
            run(
                    """
                    INSERT INTO server_members(server_id,user_id) VALUES ('s_105p','u_105_owner'),
                        ('s_105p','u_105_minjae'),('s_105p','u_105_haneul'),('s_105p','u_105_near')
                    """);
            run(
                    """
                    INSERT INTO channel_categories(category_id,server_id,name) VALUES
                        ('cat_105_staff','s_105p','운영'),('cat_105_empty','s_105p','빈 분류')
                    """);
            run(
                    """
                    INSERT INTO channels(channel_id,server_id,category_id,name,type) VALUES
                        ('c_105_text','s_105p','cat_105_staff','운영 기록','text'),
                        ('c_105_voice','s_105p','cat_105_staff','운영진','voice'),
                        ('c_105_open','s_105p',NULL,'모두의 음성','voice')
                    """);
            run(
                    """
                    INSERT INTO server_custom_roles(server_id,role_id,name,color,position,manage_channels) VALUES
                        ('s_105p','role_105_staff','운영진','#123456',1,false),
                        ('s_105p','role_105_manage','채널 담당','#123456',2,true)
                    """);
            run(
                    """
                    INSERT INTO server_custom_role_assignments(server_id,user_id,role_id) VALUES
                        ('s_105p','u_105_minjae','role_105_staff'),('s_105p','u_105_haneul','role_105_manage')
                    """);
            for (var channel : List.of(TEXT, VOICE)) {
                db.sql(
                                "INSERT INTO channel_permission_settings(server_id,channel_id,is_private) VALUES ('s_105p',?,true)")
                        .param(channel)
                        .update();
                db.sql(
                                """
                                INSERT INTO channel_permission_grants(server_id,channel_id,action,role_id,administrator,allowed)
                                VALUES ('s_105p',?,'read','role_105_staff',false,true)
                                """)
                        .param(channel)
                        .update();
            }
        });
        owner = login(sessions, "u_105_owner");
        minjae = login(sessions, "u_105_minjae");
        haneul = login(sessions, "u_105_haneul");
        neighbor = login(sessions, "u_105_near");
    }

    @AfterEach
    void cleanup() {
        http.shutdownNow();
        logins.forEach(sessions::deleteById);
        tx.executeWithoutResult(status -> {
            var rooms =
                    db.sql(
                                    "SELECT DISTINCT room_id FROM participants WHERE user_id LIKE 'u\\_105\\_%'")
                            .query(String.class)
                            .list();
            for (var room : rooms) {
                for (var table :
                        List.of(
                                "consent_history",
                                "room_invites",
                                "room_terms",
                                "participants",
                                "rooms")) {
                    db.sql("DELETE FROM " + table + " WHERE room_id=?").param(room).update();
                }
            }
            run("DELETE FROM consent_history WHERE actor_id LIKE 'u\\_105\\_%'");
            run("DELETE FROM channels WHERE server_id='s_105p'");
            run("DELETE FROM channel_categories WHERE server_id='s_105p'");
            run("DELETE FROM server_members WHERE server_id='s_105p'");
            run("DELETE FROM servers WHERE server_id='s_105p'");
            run("DELETE FROM users WHERE user_id LIKE 'u\\_105\\_%'");
        });
    }

    private void run(String sql) {
        db.sql(sql).update();
    }

    private <S extends Session> String login(SessionRepository<S> store, String user) {
        S session = store.createSession();
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(
                        UsernamePasswordAuthenticationToken.authenticated(
                                user, null, List.of(new SimpleGrantedAuthority("ROLE_USER")))));
        session.setAttribute("id_changed_at", System.currentTimeMillis());
        store.save(session);
        logins.add(session.getId());
        return Base64.getEncoder().encodeToString(session.getId().getBytes(StandardCharsets.UTF_8));
    }

    private HttpRequest request(String cookie, String method, String path, @Nullable String body) {
        var body0 =
                body == null
                        ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body);
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1" + path))
                .timeout(Duration.ofSeconds(12))
                .header("Cookie", "SESSION=" + cookie)
                .header("Content-Type", "application/json")
                .method(method, body0)
                .build();
    }

    private JsonNode call(
            String cookie, String method, String path, @Nullable String body, int expected)
            throws Exception {
        var response =
                http.send(
                        request(cookie, method, path, body), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(expected);
        return json.readTree(response.body().isEmpty() ? "{}" : response.body());
    }

    private static String contract(String name) throws Exception {
        return Files.readString(Path.of("../contracts/server/" + name + ".json"));
    }

    private JsonNode join(String cookie, String channel, int expected) throws Exception {
        return call(
                cookie,
                "POST",
                "/channels/" + channel + "/join",
                contract("voice-join.request"),
                expected);
    }

    private List<String> names(JsonNode detail, String list) {
        return StreamSupport.stream(detail.required(list).spliterator(), false)
                .map(item -> item.required("name").asString())
                .toList();
    }

    private JsonNode detail(String cookie) throws Exception {
        return call(cookie, "GET", "/servers/" + SERVER, null, 200);
    }

    private int count(String sql) {
        return db.sql(sql).query(Integer.class).single();
    }

    private void dropStaffRole() {
        run(
                "DELETE FROM server_custom_role_assignments WHERE server_id='s_105p' AND user_id='u_105_minjae'");
    }

    private void left(JsonNode entry, ParticipantLeaveReason reason) {
        verify(events, timeout(3000))
                .publishParticipantLeft(
                        eq(entry.required("room_id").asString()),
                        eq(entry.required("participant_id").asString()),
                        anyInt(),
                        eq(reason));
    }

    /** 먼저 나간 사람의 알림에 뒤에 나갈 사람이 방장이 됐다는 내용이 섞이지 않는지도 본다. */
    private void leftInOrder(ParticipantLeaveReason reason, JsonNode first, JsonNode last) {
        left(first, reason);
        left(last, reason);
        var order = inOrder(events);
        for (var entry : List.of(first, last)) {
            order.verify(events)
                    .publishParticipantLeft(
                            any(),
                            eq(entry.required("participant_id").asString()),
                            anyInt(),
                            eq(reason));
        }
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "PP105_BROWSER", matches = "1")
    @DisplayName("운영 웹 빌드와 실제 통화 서버로 세 계정의 목록, 이름 변경, 통화 중 삭제를 확인한다")
    void browser() throws Exception {
        // 시간이 지나 끝내도 어디까지 했는지 볼 수 있게 출력을 파일로 받는다.
        var log = Files.createTempFile("private-channels", ".log");
        var builder =
                new ProcessBuilder("node", "integration/private-channels.mjs")
                        .directory(new File("../frontend"))
                        .redirectErrorStream(true)
                        .redirectOutput(log.toFile());
        builder.environment()
                .putAll(
                        Map.of(
                                "TEST_PORT", Integer.toString(port),
                                "TEST_OWNER", owner,
                                "TEST_ALLOWED", minjae,
                                "TEST_HIDDEN", neighbor));
        var process = builder.start();
        try {
            boolean ended = process.waitFor(60, TimeUnit.SECONDS);
            var output = Files.readString(log);
            assertThat(ended).as(output).isTrue();
            assertThat(process.exitValue()).as(output).isZero();
            System.out.print(output);
        } finally {
            process.destroyForcibly();
            Files.deleteIfExists(log);
        }
    }

    @Test
    @DisplayName("비공개 채널은 허용한 사람의 목록에만 나오고, 가려진 사람의 응답에는 이름도 통화 명단도 없다")
    void hidesFromList() throws Exception {
        join(minjae, VOICE, 201);
        for (var allowed : List.of(owner, minjae)) {
            var detail = detail(allowed);
            assertThat(names(detail, "channels"))
                    .containsExactlyInAnyOrder("운영 기록", "운영진", "모두의 음성");
            assertThat(names(detail, "categories")).containsExactlyInAnyOrder("운영", "빈 분류");
        }
        for (var hidden : List.of(haneul, neighbor)) {
            var detail = detail(hidden);
            assertThat(names(detail, "channels")).containsExactly("모두의 음성");
            // 채널이 모두 가려진 분류는 이름도 숨기고, 원래 빈 분류는 그대로 보여 준다.
            assertThat(names(detail, "categories")).containsExactly("빈 분류");
            assertThat(detail.toString()).doesNotContain("운영", TEXT, VOICE);
        }
        assertThat(detail(haneul).required("can_manage_channels").asBoolean()).isTrue();
        assertThat(detail(neighbor).required("can_manage_channels").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("비공개 음성 채널에는 볼 수 있는 사람만 들어간다")
    void onlyReadersJoin() throws Exception {
        for (var hidden : List.of(haneul, neighbor)) {
            var refused = join(hidden, VOICE, 403);
            assertThat(refused.required("code").asString()).isEqualTo("FORBIDDEN");
            // 가려진 글 채널도 없는 채널과 똑같이 답한다.
            assertThat(join(hidden, TEXT, 403)).isEqualTo(refused);
            assertThat(join(hidden, "c_105_absent", 403)).isEqualTo(refused);
        }
        join(minjae, TEXT, 422);
        assertThat(count("SELECT count(*) FROM rooms WHERE voice_channel_id='c_105_voice'"))
                .isZero();
        join(minjae, VOICE, 201);
        join(neighbor, OPEN, 201);
    }

    @Test
    @DisplayName("여러 사람의 자리를 한 번에 확인한 결과는 한 명씩 확인한 결과와 같다")
    void checksSeatsTogether() {
        var seats = new ArrayList<ChannelAccess.Seat>();
        for (var channel : List.of(VOICE, TEXT, OPEN, "c_105_absent")) {
            for (var user : List.of("owner", "minjae", "haneul", "near", "absent")) {
                seats.add(new ChannelAccess.Seat("u_105_" + user, channel));
            }
        }
        var expected =
                seats.stream()
                        .filter(seat ->
                                access.can(seat.userId(), seat.channelId(), ChannelPermission.READ))
                        .toList();
        // 비공개 채널 두 개는 주인과 민재만, 열린 채널은 네 명 모두 읽는다.
        assertThat(expected).hasSize(8);
        assertThat(access.readableSeats(seats)).containsExactlyInAnyOrderElementsOf(expected);
    }

    @Test
    @DisplayName("통화 중에 볼 권한을 잃은 사람만 나가고, 권한을 돌려받으면 같은 통화에 다시 들어온다")
    void leavesWhenHidden() throws Exception {
        var host = join(owner, VOICE, 201);
        var lost = join(minjae, VOICE, 201);
        var other = join(neighbor, OPEN, 201);

        tx.executeWithoutResult(status -> {
            dropStaffRole();
            calls.leaveHidden(SERVER);
        });

        left(lost, ParticipantLeaveReason.ACCESS_LOST);
        for (var stays : List.of(host, other)) {
            verify(events, never())
                    .publishParticipantLeft(
                            any(),
                            eq(stays.required("participant_id").asString()),
                            anyInt(),
                            any());
        }
        join(minjae, VOICE, 403);
        run(
                "INSERT INTO server_custom_role_assignments(server_id,user_id,role_id) VALUES ('s_105p','u_105_minjae','role_105_staff')");
        assertThat(join(minjae, VOICE, 201).required("room_id"))
                .isEqualTo(host.required("room_id"));
    }

    @ParameterizedTest
    @DisplayName("역할 회수, 역할 삭제, 채널 권한 저장과 초기화로 못 보게 된 사람은 바로 통화에서 나간다")
    @ValueSource(strings = {"unassign", "delete", "replace", "reset"})
    void leavesWhenOwnerRevokes(String change) throws Exception {
        var host = join(owner, VOICE, 201);
        var lost = join(minjae, VOICE, 201);
        var settings = "/channels/" + VOICE + "/permissions";
        var version = call(owner, "GET", settings, null, 200).required("version").asString();
        switch (change) {
            case "unassign" ->
                    call(
                            owner,
                            "DELETE",
                            "/servers/s_105p/members/u_105_minjae/roles/role_105_staff",
                            null,
                            204);
            case "delete" ->
                    call(owner, "DELETE", "/servers/s_105p/roles/role_105_staff", null, 204);
            case "replace" ->
                    call(
                            owner,
                            "PUT",
                            settings,
                            """
                            {"operation":"replace","version":"%s","is_private":true,"rules":[
                              {"action":"read","audience":"user","target_id":"u_105_haneul","allowed":true}]}
                            """
                                    .formatted(version),
                            200);
            default ->
                    call(
                            owner,
                            "PUT",
                            settings,
                            "{\"operation\":\"reset\",\"version\":\"%s\"}".formatted(version),
                            200);
        }
        left(lost, ParticipantLeaveReason.ACCESS_LOST);
        verify(events, never())
                .publishParticipantLeft(
                        any(), eq(host.required("participant_id").asString()), anyInt(), any());
        join(minjae, VOICE, 403);
    }

    @Test
    @DisplayName("다른 길로 아직 볼 수 있으면 역할을 빼도 통화에 남고, 거부 규칙이 있는 역할을 받으면 나간다")
    void judgesByFinalPermission() throws Exception {
        run(
                """
                INSERT INTO channel_permission_grants(server_id,channel_id,action,user_id,administrator,allowed)
                VALUES ('s_105p','c_105_voice','read','u_105_minjae',false,true)
                """);
        var stays = join(minjae, VOICE, 201);
        var roles = "/servers/s_105p/members/%s/roles/%s";
        call(owner, "DELETE", roles.formatted("u_105_minjae", "role_105_staff"), null, 204);

        // 열린 채널에서 채널 담당 역할만 읽기를 거부한다.
        run(
                "INSERT INTO channel_permission_settings(server_id,channel_id,is_private) VALUES ('s_105p','c_105_open',false)");
        run(
                """
                INSERT INTO channel_permission_grants(server_id,channel_id,action,role_id,administrator,allowed)
                VALUES ('s_105p','c_105_open','read',NULL,false,true),
                       ('s_105p','c_105_open','read','role_105_manage',false,false)
                """);
        var denied = join(neighbor, OPEN, 201);
        call(owner, "PUT", roles.formatted("u_105_near", "role_105_manage"), null, 204);

        left(denied, ParticipantLeaveReason.ACCESS_LOST);
        verify(events, never())
                .publishParticipantLeft(
                        any(), eq(stays.required("participant_id").asString()), anyInt(), any());
    }

    /** 지금 트랜잭션이 잡은 잠금을 다른 연결이 기다릴 때까지 기다린다. 관계없는 연결의 대기는 세지 않는다. */
    private void awaitBlocked() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (count(
                        "SELECT count(*) FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))")
                == 0) {
            assertThat(System.nanoTime()).as("다른 요청이 잠금을 기다려야 한다").isLessThan(deadline);
        }
    }

    @Test
    @DisplayName("권한을 거두는 사이에 방장이 바뀌면 바뀐 방장이 마지막에 나간다")
    void newHostLeavesLast() throws Exception {
        run(
                "INSERT INTO server_custom_role_assignments(server_id,user_id,role_id) VALUES ('s_105p','u_105_haneul','role_105_staff')");
        var before = join(minjae, VOICE, 201);
        var after = join(haneul, VOICE, 201);
        var room = before.required("room_id").asString();
        var revoked = new AtomicReference<CompletableFuture<Void>>();

        tx.executeWithoutResult(status -> {
            db.sql("SELECT 1 FROM rooms WHERE room_id=? FOR UPDATE")
                    .param(room)
                    .query(Integer.class)
                    .single();
            revoked.set(
                    CompletableFuture.runAsync(() ->
                            tx.executeWithoutResult(other -> {
                                run(
                                        "DELETE FROM server_custom_role_assignments WHERE role_id='role_105_staff'");
                                calls.leaveHidden(SERVER);
                            })));
            awaitBlocked();
            for (var entry : List.of(before, after)) {
                db.sql("UPDATE participants SET is_host=? WHERE participant_id=?")
                        .params(entry == after, entry.required("participant_id").asString())
                        .update();
            }
        });
        revoked.get().get(10, TimeUnit.SECONDS);

        leftInOrder(ParticipantLeaveReason.ACCESS_LOST, before, after);
    }

    @Test
    @DisplayName("서버 멤버가 아니게 된 사람은 누구나 볼 수 있는 채널의 통화에서도 나가고 다시 들어오지 못한다")
    void leavesWithMembership() throws Exception {
        var gone = join(neighbor, OPEN, 201);
        var stays = join(haneul, OPEN, 201);

        tx.executeWithoutResult(status -> {
            run("DELETE FROM server_members WHERE server_id='s_105p' AND user_id='u_105_near'");
            calls.leaveHidden(SERVER);
        });

        left(gone, ParticipantLeaveReason.ACCESS_LOST);
        verify(events, never())
                .publishParticipantLeft(
                        any(), eq(stays.required("participant_id").asString()), anyInt(), any());
        join(neighbor, OPEN, 403);
    }

    @Test
    @DisplayName("차단된 사람은 멤버 정보가 남아도 통화에서 나가고, 타임아웃된 사람은 채널을 볼 수 있어 남는다")
    void leavesWhenBanned() throws Exception {
        var banned = join(neighbor, OPEN, 201);
        var timedOut = join(haneul, OPEN, 201);
        String request =
                """
                {"request_id":"%s","expected_user_id":"u_105_owner","reason":"시험"%s}
                """;
        call(
                owner,
                "PUT",
                "/servers/s_105p/bans/u_105_near",
                request.formatted(UUID.randomUUID(), ""),
                204);
        call(
                owner,
                "PUT",
                "/servers/s_105p/members/u_105_haneul/timeout",
                request.formatted(UUID.randomUUID(), ",\"duration_seconds\":600"),
                204);

        tx.executeWithoutResult(status -> calls.leaveHidden(SERVER));

        left(banned, ParticipantLeaveReason.ACCESS_LOST);
        verify(events, never())
                .publishParticipantLeft(
                        any(), eq(timedOut.required("participant_id").asString()), anyInt(), any());
        join(neighbor, OPEN, 403);
    }

    @Test
    @DisplayName("방장과 다른 사람이 함께 권한을 잃으면 방장이 마지막에 나가고, 남은 사람이 바로 방장이 된다")
    void hostLeavesLast() throws Exception {
        run(
                "INSERT INTO server_custom_role_assignments(server_id,user_id,role_id) VALUES ('s_105p','u_105_haneul','role_105_staff')");
        var host = join(minjae, VOICE, 201);
        var guest = join(haneul, VOICE, 201);
        var stays = join(owner, VOICE, 201);

        tx.executeWithoutResult(status -> {
            run("DELETE FROM server_custom_role_assignments WHERE role_id='role_105_staff'");
            calls.leaveHidden(SERVER);
        });

        leftInOrder(ParticipantLeaveReason.ACCESS_LOST, guest, host);
        assertThat(
                        db.sql(
                                        "SELECT participant_id FROM participants WHERE room_id=? AND left_at IS NULL AND is_host")
                                .param(host.required("room_id").asString())
                                .query(String.class)
                                .single())
                .isEqualTo(stays.required("participant_id").asString());
    }

    @Test
    @DisplayName("권한 변경을 저장하지 못하면 통화에서도 내보내지 않는다")
    void keepsCallOnRollback() throws Exception {
        var entry = join(minjae, VOICE, 201);
        tx.executeWithoutResult(status -> {
            dropStaffRole();
            calls.leaveHidden(SERVER);
            status.setRollbackOnly();
        });
        verify(events, never()).publishParticipantLeft(any(), any(), anyInt(), any());
        assertThat(
                        db.sql("SELECT left_at IS NULL FROM participants WHERE participant_id=?")
                                .param(entry.required("participant_id").asString())
                                .query(Boolean.class)
                                .single())
                .isTrue();
        assertThatThrownBy(() -> calls.leaveHidden(SERVER))
                .isInstanceOf(IllegalTransactionStateException.class);
    }

    @Test
    @DisplayName("권한을 회수하는 중에 들어오려던 사람은 회수가 끝난 뒤의 권한으로 거절한다")
    void joinWaitsForRevocation() throws Exception {
        var waiting = new CompletableFuture<HttpResponse<String>>();
        tx.executeWithoutResult(status -> {
            // 역할을 바꾸는 API와 같은 잠금이다.
            db.sql("SELECT 1 FROM servers WHERE server_id='s_105p' FOR UPDATE")
                    .query(Integer.class)
                    .single();
            dropStaffRole();
            http.sendAsync(
                            request(
                                    minjae,
                                    "POST",
                                    "/channels/" + VOICE + "/join",
                                    read("voice-join.request")),
                            HttpResponse.BodyHandlers.ofString())
                    .thenAccept(waiting::complete);
            awaitBlocked();
            calls.leaveHidden(SERVER);
        });
        assertThat(waiting.get(10, TimeUnit.SECONDS).statusCode()).isEqualTo(403);
        assertThat(count("SELECT count(*) FROM rooms WHERE voice_channel_id='c_105_voice'"))
                .isZero();
    }

    private static String read(String name) {
        try {
            return contract(name);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    @DisplayName("채널 관리 권한이 있으면 이름을 바꾸고, 통화 중이면 방 이름도 함께 바뀐다")
    void renames() throws Exception {
        var entry = join(neighbor, OPEN, 201);
        var path = "/channels/" + OPEN;
        var body = contract("channel-update.request");
        var saved = call(haneul, "PATCH", path, body, 200);
        var expected = json.readTree(contract("channel-update.response"));
        assertThat(saved.propertyNames()).isEqualTo(expected.propertyNames());
        assertThat(saved.required("channel_id").asString()).isEqualTo(OPEN);
        assertThat(saved.required("name")).isEqualTo(expected.required("name"));
        assertThat(names(detail(neighbor), "channels")).containsExactly("새벽 배그");

        var room = ArgumentCaptor.forClass(RoomResponse.class);
        verify(events, timeout(3000))
                .publishRoomUpdated(eq(entry.required("room_id").asString()), room.capture());
        assertThat(json.valueToTree(room.getValue()).toString()).contains("새벽 배그");

        assertThat(
                        call(owner, "PATCH", path, "{\"name\":\"  듀오  \"}", 200)
                                .required("name")
                                .asString())
                .isEqualTo("듀오");
    }

    @ParameterizedTest
    @DisplayName("빈 이름과 너무 긴 이름은 저장하지 않는다")
    @ValueSource(strings = {"{}", "{\"name\":\" \"}", "{\"name\":\"가나다라마바사아자차카타파하가나다라마바사아자차카타파\"}"})
    void rejectsInvalidName(String body) throws Exception {
        call(owner, "PATCH", "/channels/" + OPEN, body, 422);
        assertThat(names(detail(neighbor), "channels")).containsExactly("모두의 음성");
    }

    @Test
    @DisplayName("관리 권한이 없거나 그 채널을 볼 수 없으면 바꾸지도 지우지도 못하고, 없는 채널과 똑같이 답한다")
    void refusesManagement() throws Exception {
        var body = contract("channel-update.request");
        record Attempt(String cookie, String channel) {}
        for (var attempt :
                List.of(
                        new Attempt(neighbor, OPEN),
                        new Attempt(minjae, TEXT),
                        new Attempt(haneul, TEXT),
                        new Attempt(haneul, VOICE),
                        new Attempt(owner, "c_105_absent"))) {
            var path = "/channels/" + attempt.channel();
            var rename = call(attempt.cookie(), "PATCH", path, body, 403);
            var delete = call(attempt.cookie(), "DELETE", path, null, 403);
            assertThat(rename.required("code").asString()).isEqualTo("FORBIDDEN");
            assertThat(delete).isEqualTo(rename);
        }
        assertThat(names(detail(owner), "channels"))
                .containsExactlyInAnyOrder("운영 기록", "운영진", "모두의 음성");
    }

    @Test
    @DisplayName("글 채널을 지우면 글과 알림 설정, 권한 설정이 함께 지워지고 다른 채널은 남는다")
    void deletesText() throws Exception {
        var message = "{\"client_message_id\":\"%s\",\"text\":\"연습\"}".formatted(UUID.randomUUID());
        run(
                """
                INSERT INTO channel_permission_grants(server_id,channel_id,action,role_id,administrator,allowed)
                VALUES ('s_105p','c_105_text','write','role_105_staff',false,true)
                """);
        var kept =
                call(minjae, "POST", "/channels/" + TEXT + "/messages", message, 201)
                        .required("message_id")
                        .asString();
        var path = "/channels/" + TEXT + "/messages/" + kept;
        call(minjae, "PUT", path + "/reactions/%E2%9C%85", null, 204);
        call(owner, "PUT", path + "/pin", null, 204);
        var reactions = "SELECT count(*) FROM message_reactions WHERE message_id='" + kept + "'";
        var pins = "SELECT count(*) FROM messages WHERE pin_target='" + kept + "'";
        assertThat(count(reactions)).isPositive();
        assertThat(count(pins)).isPositive();
        var second =
                "{\"client_message_id\":\"%s\",\"text\":\"지울 글\"}".formatted(UUID.randomUUID());
        var erased =
                call(minjae, "POST", "/channels/" + TEXT + "/messages", second, 201)
                        .required("message_id")
                        .asString();
        call(minjae, "DELETE", "/channels/" + TEXT + "/messages/" + erased, null, 204);
        var original =
                "SELECT count(*) FROM deleted_message_contents WHERE message_id='" + erased + "'";
        assertThat(count(original)).isPositive();
        run(
                "INSERT INTO notification_overrides(user_id,server_id,channel_id,mode) VALUES ('u_105_minjae','s_105p','c_105_text','MUTE')");
        var tables =
                List.of(
                        "messages",
                        "channel_message_heads",
                        "pending_message_deletions",
                        "notification_overrides",
                        "channel_permission_settings",
                        "channel_permission_grants");
        for (var table : tables) {
            assertThat(count("SELECT count(*) FROM " + table + " WHERE channel_id='c_105_text'"))
                    .as(table)
                    .isPositive();
        }

        call(owner, "DELETE", "/channels/" + TEXT, null, 204);

        for (var table : tables) {
            assertThat(count("SELECT count(*) FROM " + table + " WHERE channel_id='c_105_text'"))
                    .as(table)
                    .isZero();
        }
        assertThat(count(original)).isZero();
        assertThat(count(reactions)).isZero();
        assertThat(count(pins)).isZero();
        assertThat(names(detail(owner), "channels")).containsExactlyInAnyOrder("운영진", "모두의 음성");
        call(owner, "DELETE", "/channels/" + TEXT, null, 403);
        call(minjae, "GET", "/channels/" + TEXT + "/messages", null, 403);
    }

    @Test
    @DisplayName("환영 글을 올리는 채널을 지우는 사이에 누가 가입해도 둘 다 끝나고 환영 채널은 비워진다")
    void deletesWelcomeChannelWhileJoining() throws Exception {
        run("INSERT INTO users(user_id,nickname,tag) VALUES ('u_105_new','새봄','0505')");
        run(
                "UPDATE servers SET visibility='public', welcome_channel_id='c_105_text' WHERE server_id='s_105p'");
        var deleted = new AtomicReference<CompletableFuture<HttpResponse<String>>>();

        tx.executeWithoutResult(status -> {
            // 가입은 서버 행을 읽기로 잠근 뒤 환영 글을 쓴다. 그 사이에 삭제가 끼어든다.
            db.sql("SELECT 1 FROM servers WHERE server_id='s_105p' FOR SHARE")
                    .query(Integer.class)
                    .single();
            deleted.set(
                    http.sendAsync(
                            request(owner, "DELETE", "/channels/" + TEXT, null),
                            HttpResponse.BodyHandlers.ofString()));
            awaitBlocked();
            servers.join("u_105_new", SERVER, null);
        });

        assertThat(deleted.get().get(10, TimeUnit.SECONDS).statusCode()).isEqualTo(204);
        assertThat(
                        count(
                                "SELECT count(*) FROM server_members WHERE server_id='s_105p' AND user_id='u_105_new'"))
                .isEqualTo(1);
        assertThat(
                        count(
                                "SELECT count(*) FROM servers WHERE server_id='s_105p' AND welcome_channel_id IS NULL"))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("관리자도 볼 수 없는 채널은 환영 채널로 고르지 못하고, 없는 채널과 똑같이 답한다")
    void hidesFromOnboarding() throws Exception {
        run("INSERT INTO server_member_roles VALUES ('s_105p','u_105_near','admin')");
        var path = "/servers/" + SERVER + "/onboarding";

        for (var channel : List.of(TEXT, "c_105_none")) {
            call(neighbor, "PATCH", path, "{\"welcome_channel_id\":\"" + channel + "\"}", 404);
        }
        call(owner, "PATCH", path, "{\"welcome_channel_id\":\"" + TEXT + "\"}", 200);
    }

    @Test
    @DisplayName("통화 중인 음성 채널을 지우면 모두 나가고 방까지 사라지며 다른 통화는 이어진다")
    void deletesDuringCall() throws Exception {
        var host = join(owner, VOICE, 201);
        var guest = join(minjae, VOICE, 201);
        var other = join(neighbor, OPEN, 201);

        call(owner, "DELETE", "/channels/" + VOICE, null, 204);

        leftInOrder(ParticipantLeaveReason.CHANNEL_DELETED, guest, host);
        verify(events, never())
                .publishParticipantLeft(
                        any(), eq(other.required("participant_id").asString()), anyInt(), any());
        assertThat(
                        db.sql("SELECT count(*) FROM rooms WHERE room_id=?")
                                .param(host.required("room_id").asString())
                                .query(Integer.class)
                                .single())
                .isZero();
        join(minjae, VOICE, 403);
        // 나간 사람은 바로 다른 통화에 들어갈 수 있다.
        join(minjae, OPEN, 201);
    }
}
