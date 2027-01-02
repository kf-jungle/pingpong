package com.pingpong.api.chat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.notification.PersonalSocket;
import com.pingpong.api.server.ChannelPermission;
import com.pingpong.api.server.DirectMessageAccess;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "spring.web.resources.static-locations=file:../frontend/dist/",
            "server.address=127.0.0.1"
        })
@Import(TestcontainersConfiguration.class)
class MessageTests {
    @LocalServerPort int port;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;
    @Autowired SessionRepository<?> sessions;
    @Autowired JsonMapper json;
    @Autowired MessageService service;
    @Autowired MessageRepository messages;
    @Autowired RoomInviteMessages invites;
    @MockitoSpyBean DirectMessageAccess dm;
    @MockitoSpyBean PersonalSocket socket;
    private final HttpClient http = HttpClient.newHttpClient();
    private final List<String> ids = new ArrayList<>();
    private String a, b, out;

    private <S extends Session> String login(SessionRepository<S> repo, String user) {
        S session = repo.createSession();
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(
                        UsernamePasswordAuthenticationToken.authenticated(
                                user, null, List.of(new SimpleGrantedAuthority("ROLE_USER")))));
        session.setAttribute("id_changed_at", System.currentTimeMillis());
        repo.save(session);
        ids.add(session.getId());
        return Base64.getEncoder()
                .encodeToString(session.getId().getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    @BeforeEach
    void setup() {
        tx.executeWithoutResult(status -> {
            db.sql(
                            "INSERT INTO users(user_id,nickname,tag) VALUES ('u_a','해솔','0041'),('u_b','여름','0114'),('u_out','외부','0099')")
                    .update();
            db.sql(
                            "INSERT INTO servers(server_id,name,owner_user_id) VALUES ('s_41','테스트 서버','u_a')")
                    .update();
            db.sql(
                            "INSERT INTO server_members(server_id,user_id) VALUES ('s_41','u_a'),('s_41','u_b')")
                    .update();
            db.sql(
                            "INSERT INTO channels(channel_id,server_id,name,type) VALUES ('c_41','s_41','일반','text'),('c_42','s_41','공지','announcement'),('c_43','s_41','통화','voice'),('dm_41',null,null,'direct')")
                    .update();
        });
        a = login(sessions, "u_a");
        b = login(sessions, "u_b");
        out = login(sessions, "u_out");
    }

    @AfterEach
    void cleanup() {
        http.shutdownNow();
        ids.forEach(sessions::deleteById);
        tx.executeWithoutResult(status -> {
            db.sql(
                            "DELETE FROM channels WHERE server_id='s_41' OR channel_id IN ('dm_41','group_41')")
                    .update();
            db.sql("DELETE FROM server_members WHERE server_id='s_41'").update();
            db.sql("DELETE FROM servers WHERE server_id='s_41'").update();
            db.sql("DELETE FROM users WHERE user_id IN ('u_a','u_b','u_out')").update();
        });
    }

    private HttpRequest request(String cookie, String path, String body) {
        String[] parts = path.split("\\?", 2);
        String url = "http://127.0.0.1:" + port + "/api/v1/channels/" + parts[0] + "/messages";
        if (parts.length > 1) url += "?" + parts[1];
        var r =
                HttpRequest.newBuilder(URI.create(url))
                        .timeout(Duration.ofSeconds(10))
                        .header("Cookie", "SESSION=" + cookie);
        if (body != null)
            r.header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body));
        return r.build();
    }

    private JsonNode call(String cookie, String path, String body, int expected) throws Exception {
        var result = http.send(request(cookie, path, body), HttpResponse.BodyHandlers.ofString());
        assertThat(result.statusCode()).as(result.body()).isEqualTo(expected);
        return json.readTree(result.body());
    }

    private String input(String id, String text) {
        return json.writeValueAsString(Map.of("text", text, "client_message_id", id));
    }

    @Test
    @DisplayName("동시 재시도는 한 건만 저장하고 새 전송과 다른 작성자는 별개다")
    void concurrent() throws Exception {
        var req = request(a, "c_41", input("once", "같은 글"));
        var responses =
                java.util.stream.IntStream.range(0, 6)
                        .mapToObj(i -> http.sendAsync(req, HttpResponse.BodyHandlers.ofString()))
                        .toList()
                        .stream()
                        .map(CompletableFuture::join)
                        .toList();
        assertThat(responses)
                .extracting(HttpResponse::statusCode)
                .containsExactlyInAnyOrder(201, 200, 200, 200, 200, 200);
        assertThat(responses)
                .extracting(HttpResponse::body)
                .containsOnly(responses.getFirst().body());
        call(a, "c_41", input("once", "다른 글"), 422);
        assertThat(call(b, "c_41", input("once", "같은 글"), 201).get("channel_seq").asString())
                .isEqualTo("2");
        assertThat(call(a, "c_41", input("twice", "같은 글"), 201).get("channel_seq").asString())
                .isEqualTo("3");
        assertThat(call(a, "c_41", null, 200).get("items").size()).isEqualTo(3);
    }

    @Test
    @DisplayName("설정 기능을 켜지 않은 서버는 로그인해도 권한 조회와 변경에 501을 유지한다")
    void permissionApiDisabled() throws Exception {
        var url = URI.create("http://127.0.0.1:" + port + "/api/v1/channels/c_41/permissions");
        var req = HttpRequest.newBuilder(url).header("Cookie", "SESSION=" + a);
        assertThat(
                        http.send(req.GET().build(), HttpResponse.BodyHandlers.discarding())
                                .statusCode())
                .isEqualTo(501);
        assertThat(
                        http.send(
                                        req.PUT(HttpRequest.BodyPublishers.noBody()).build(),
                                        HttpResponse.BodyHandlers.discarding())
                                .statusCode())
                .isEqualTo(501);
    }

    @Test
    @DisplayName("같은 세션에서 읽기만 회수해도 쓰기 요청을 거절하고 재허용하면 다시 전송한다")
    void readRevocationBlocksWrite() throws Exception {
        db.sql(
                        "INSERT INTO channel_permission_settings(server_id,channel_id,is_private) VALUES ('s_41','c_41',true)")
                .update();
        db.sql(
                        """
                        INSERT INTO channel_permission_grants(server_id,channel_id,action,user_id,allowed,administrator)
                        VALUES ('s_41','c_41','read','u_b',true,false), ('s_41','c_41','write','u_b',true,false)
                        """)
                .update();
        call(b, "c_41", input("before", "허용"), 201);
        db.sql(
                        "UPDATE channel_permission_grants SET allowed=false WHERE channel_id='c_41' AND action='read'")
                .update();
        call(b, "c_41", null, 403);
        call(b, "c_41", input("blocked", "차단"), 403);
        assertThat(call(a, "c_41", null, 200).get("items").size()).isEqualTo(1);
        db.sql(
                        "UPDATE channel_permission_grants SET allowed=true WHERE channel_id='c_41' AND action='read'")
                .update();
        call(b, "c_41", input("after", "복구"), 201);
    }

    @Test
    @DisplayName("권한 없는 조회와 전송, 잘못된 입력은 저장하지 않는다")
    void rejects() throws Exception {
        for (String channel : List.of("c_41", "dm_41", "missing", "c_43")) {
            String user = channel.equals("c_41") ? out : a;
            call(user, channel, null, 403);
            call(user, channel, input("id", "거절"), 403);
        }
        call(b, "c_42", input("x", "공지"), 403);
        call(a, "c_42", input("x", "공지"), 201);
        call(b, "c_42", null, 200);
        call(a, "c_41", input("id", " "), 422);
        call(a, "c_41", input("id", "글".repeat(4001)), 422);
        call(a, "c_41", "{\"client_message_id\":\"x\",\"text\":\"글\",\"file_ids\":[\"f\"]}", 422);
        for (String query :
                List.of(
                        "before=0",
                        "limit=101",
                        "after=1",
                        "after=0&before=1",
                        "through=0",
                        "after=-1",
                        "after=9999999999999999999")) call(a, "c_41?" + query, null, 422);
        assertThat(call(a, "c_41", null, 200).get("items").size()).isZero();
    }

    @Test
    @DisplayName("삭제된 기준 글과 새 글이 섞여도 고정한 상한까지 순번대로 복구한다")
    void pages() throws Exception {
        tx.executeWithoutResult(status -> {
            db.sql("INSERT INTO channel_message_heads VALUES ('c_41',105)").update();
            db.sql(
                            "INSERT INTO messages(channel_id,channel_seq,author_id,client_message_id,body,lang) SELECT 'c_41',n,'u_a',n::text,n::text,'ko' FROM generate_series(1,105)n")
                    .update();
        });
        var page = call(b, "c_41", null, 200);
        assertThat(page.get("items").size()).isEqualTo(50);
        assertThat(page.get("next_before").asString()).isEqualTo("56");
        db.sql(
                        "UPDATE messages SET body=null,deleted_at=now() WHERE channel_id='c_41' AND channel_seq IN (56,105)")
                .update();
        assertThat(call(b, "c_41?before=56", null, 200).at("/items/0/channel_seq").asString())
                .isEqualTo("55");
        call(a, "c_41", input("new", "다음 글"), 201);
        var restored = call(b, "c_41?after=0&through=105&limit=100", null, 200);
        assertThat(restored.get("next_after").asString()).isEqualTo("101");
        var tail = call(b, "c_41?after=101&through=105", null, 200);
        assertThat(tail.get("items").size()).isEqualTo(3);
        assertThat(tail.at("/items/2/channel_seq").asString()).isEqualTo("104");
        assertThat(tail.get("next_after").isNull()).isTrue();
        assertThat(tail.get("through").asString()).isEqualTo("105");
    }

    // DB가 만든 메시지 ID와 시각만 치환하고 나머지는 웹과 같은 계약 파일로 비교한다.
    private JsonNode contract(String path, JsonNode saved) throws Exception {
        String fixture =
                java.nio.file.Files.readString(
                        java.nio.file.Path.of("../contracts", path + ".json"));
        return json.readTree(
                fixture.replace("\"m_41\"", saved.get("message_id").toString())
                        .replace("2026-12-31T02:30:00Z", saved.get("created_at").asString()));
    }

    private WebSocket subscribe(String cookie, LinkedBlockingQueue<String> received)
            throws Exception {
        var ready = new CompletableFuture<Boolean>();
        var ws =
                http.newWebSocketBuilder()
                        .header("Cookie", "SESSION=" + cookie)
                        .buildAsync(
                                URI.create("ws://127.0.0.1:" + port + "/ws/me"),
                                new WebSocket.Listener() {
                                    @Override
                                    public CompletionStage<?> onText(
                                            WebSocket ws, CharSequence data, boolean last) {
                                        // 접속하면 활동 상태도 같은 소켓으로 온다. 여기서는 메시지만 본다.
                                        if (!data.toString().contains("presence.updated"))
                                            received.add(data.toString());
                                        ws.request(1);
                                        return null;
                                    }

                                    @Override
                                    public CompletionStage<?> onPong(
                                            WebSocket ws, java.nio.ByteBuffer data) {
                                        ws.request(1);
                                        ready.complete(true);
                                        return null;
                                    }
                                })
                        .get(5, TimeUnit.SECONDS);
        ws.sendPing(java.nio.ByteBuffer.wrap(new byte[] {1})).join();
        ready.get(5, TimeUnit.SECONDS);
        return ws;
    }

    @Test
    @DisplayName("커밋된 글만 소켓으로 전달하고 재시도와 탈퇴 후 발송은 제외한다")
    void live() throws Exception {
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(b, received);
        try {
            tx.executeWithoutResult(status -> {
                service.send(
                        "u_a",
                        "c_41",
                        new SendMessageRequest(
                                "discard", "취소", null, null, List.of(), null, null, null));
                status.setRollbackOnly();
            });
            var body = input("live", "안녕 <@u_b>");
            var saved = call(a, "c_41", body, 201);
            assertThat(saved.get("channel_seq").asString()).isEqualTo("1");
            var created = json.readTree(received.poll(5, TimeUnit.SECONDS));
            assertThat(created.at("/data/message")).isEqualTo(saved);
            assertThat(created).isEqualTo(contract("websocket/message.created", saved));
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)))
                    .isEqualTo(contract("websocket/mention.created", saved));
            assertThat(call(b, "c_41?after=0&through=1", null, 200))
                    .isEqualTo(contract("chat/recovery.response", saved));
            var settings =
                    HttpRequest.newBuilder(
                                    URI.create(
                                            "http://127.0.0.1:"
                                                    + port
                                                    + "/api/v1/me/notification-settings"))
                            .timeout(Duration.ofSeconds(10))
                            .header("Cookie", "SESSION=" + b)
                            .build();
            var response = http.send(settings, HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            assertThat(json.readTree(response.body()))
                    .isEqualTo(contract("account/notification-settings.response", saved));
            call(a, "c_41", body, 200);
            db.sql("DELETE FROM server_members WHERE server_id='s_41' AND user_id='u_b'").update();
            call(b, "c_41", null, 403);
            call(a, "c_41", input("live2", "접근 철회"), 201);
            assertThat(received.poll(500, TimeUnit.MILLISECONDS)).isNull();
        } finally {
            ws.abort();
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("기존 개인 소켓에서 서버 차단·강퇴 뒤 글과 멘션은 끊기고 같은 상대의 DM은 유지된다")
    void moderationStopsServerDelivery(boolean ban) throws Exception {
        createPair();
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(b, received);
        try {
            var before = call(a, "c_41", input("before", "안녕 <@u_b>"), 201);
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)).at("/data/message"))
                    .isEqualTo(before);
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)))
                    .isEqualTo(contract("websocket/mention.created", before));

            var path = ban ? "/bans/u_b" : "/members/u_b";
            var body =
                    json.writeValueAsString(
                            Map.of(
                                    "expected_user_id",
                                    "u_a",
                                    "request_id",
                                    UUID.randomUUID(),
                                    "reason",
                                    "제재 시험"));
            var action =
                    HttpRequest.newBuilder(
                                    URI.create(
                                            "http://127.0.0.1:"
                                                    + port
                                                    + "/api/v1/servers/s_41"
                                                    + path))
                            .timeout(Duration.ofSeconds(10))
                            .header("Cookie", "SESSION=" + a)
                            .header("Content-Type", "application/json")
                            .method(
                                    ban ? "PUT" : "DELETE",
                                    HttpRequest.BodyPublishers.ofString(body))
                            .build();
            assertThat(http.send(action, HttpResponse.BodyHandlers.discarding()).statusCode())
                    .isEqualTo(204);
            call(b, "c_41", null, 403);
            call(b, "c_41", input("denied", "전송 거부"), 403);

            // 다른 수신자에게 같은 글이 도달해야 발송 큐 자체의 실패를 미전달로 오인하지 않는다.
            var echoed = new LinkedBlockingQueue<String>();
            var sender = subscribe(a, echoed);
            try {
                var after = call(a, "c_41", input("after", "제재 후 <@u_b>"), 201);
                assertThat(json.readTree(echoed.poll(5, TimeUnit.SECONDS)).at("/data/message"))
                        .isEqualTo(after);
            } finally {
                sender.abort();
            }
            var direct = call(a, "dm_41", input("direct", "개인 메시지"), 201);
            var event = json.readTree(received.poll(5, TimeUnit.SECONDS));
            assertThat(event.at("/data/channel_type").asString()).isEqualTo("direct");
            assertThat(event.at("/data/message")).isEqualTo(direct);
            assertThat(received.poll(500, TimeUnit.MILLISECONDS)).isNull();
        } finally {
            ws.abort();
        }
    }

    @Test
    @DisplayName("서버 차단 커밋을 기다린 채팅 전송은 새 소속을 다시 읽고 저장을 거부한다")
    void sendWaitsForBan() throws Exception {
        var send = request(b, "c_41", input("race", "차단과 동시 전송"));
        var pending =
                tx.execute(status -> {
                    db.sql("SELECT server_id FROM servers WHERE server_id='s_41' FOR NO KEY UPDATE")
                            .query(String.class)
                            .single();
                    db.sql(
                                    "INSERT INTO server_moderation(server_id,user_id,banned_at) VALUES ('s_41','u_b',now())")
                            .update();
                    var response = http.sendAsync(send, HttpResponse.BodyHandlers.discarding());
                    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
                    while (!db.sql(
                                    "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))")
                            .query(Boolean.class)
                            .single()) {
                        assertThat(response.isDone()).isFalse();
                        assertThat(System.nanoTime()).isLessThan(deadline);
                        java.util.concurrent.locks.LockSupport.parkNanos(
                                TimeUnit.MILLISECONDS.toNanos(20));
                    }
                    return response;
                });
        assertThat(pending.get(5, TimeUnit.SECONDS).statusCode()).isEqualTo(403);
        assertThat(call(a, "c_41", null, 200).get("items").size()).isZero();
    }

    private RoomInviteMessages.Command invitation(String channel, UUID requestId, String invite) {
        return new RoomInviteMessages.Command(
                channel, "u_a", requestId, invite, "r_1", "듀오 <@u_b>");
    }

    private void createPair() {
        db.sql("INSERT INTO dm_members(channel_id,user_id) VALUES ('dm_41','u_a'),('dm_41','u_b')")
                .update();
        db.sql(
                        "INSERT INTO dm_pairs(channel_id,user_low_id,user_high_id) VALUES ('dm_41','u_a','u_b')")
                .update();
    }

    @Test
    @DisplayName("비참여자는 기존 DM과 없는 DM을 구분할 수 없고 어느 쪽에도 저장하지 않는다")
    void outsiderCannotProbeDirect() throws Exception {
        createPair();
        for (String channel : List.of("dm_41", "dm_missing")) {
            var error = call(out, channel, input("probe", "확인"), 403);
            assertThat(error.path("code").asString()).isEqualTo("FORBIDDEN");
        }
        assertThat(
                        db.sql("SELECT count(*) FROM messages WHERE author_id='u_out'")
                                .query(Long.class)
                                .single())
                .isZero();
    }

    private void setBlocked(boolean blocked) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://127.0.0.1:" + port + "/api/v1/blocks/u_b"))
                        .timeout(Duration.ofSeconds(5))
                        .header("Cookie", "SESSION=" + a)
                        .method(blocked ? "PUT" : "DELETE", HttpRequest.BodyPublishers.noBody())
                        .build();
        assertThat(http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode())
                .isEqualTo(204);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("저장 뒤 소켓 발송 직전 차단하면 양쪽에 알리지 않고 해제 후 새 글만 한 번 보낸다")
    void blockBeforeSocket(boolean fromBlocker) throws Exception {
        createPair();
        var left = new LinkedBlockingQueue<String>();
        var right = new LinkedBlockingQueue<String>();
        var first = subscribe(a, left);
        var second = subscribe(b, right);
        var ready = new CountDownLatch(1);
        var resume = new CountDownLatch(1);
        var finished = new CountDownLatch(2);
        // 발송 큐의 권한 검사를 통과한 후 첫 소켓 호출에서 멈춘다.
        doAnswer(
                        invocation -> {
                            ready.countDown();
                            if (!resume.await(10, TimeUnit.SECONDS)) throw new TimeoutException();
                            var result = invocation.callRealMethod();
                            finished.countDown();
                            return result;
                        })
                .when(socket)
                .deliverDirect(anyString(), any(), anyString());
        try {
            String sender = fromBlocker ? a : b;
            var saved =
                    call(sender, "dm_41", input("before", fromBlocker ? "<@u_b>" : "<@u_a>"), 201);
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            setBlocked(true);
            resume.countDown();
            assertThat(finished.await(5, TimeUnit.SECONDS)).isTrue();
            for (String member : List.of(a, b)) {
                assertThat(
                                call(member, "dm_41", input("during", "차단 중"), 403)
                                        .path("code")
                                        .asString())
                        .isEqualTo("CANNOT_MESSAGE");
                var page = call(member, "dm_41", null, 200);
                assertThat(page.path("items").size()).isOne();
                assertThat(page.at("/items/0")).isEqualTo(saved);
                assertThat(page.path("direct_can_write").asBoolean()).isFalse();
            }
            assertThat(left).isEmpty();
            assertThat(right).isEmpty();
            setBlocked(false);
            var body = input("after", "해제 후");
            var next = call(sender, "dm_41", body, 201);
            assertThat(call(sender, "dm_41", body, 200)).isEqualTo(next);
            assertThat(next.path("channel_seq").asString()).isEqualTo("2");
            for (var received : List.of(left, right)) {
                var event = json.readTree(received.poll(5, TimeUnit.SECONDS));
                assertThat(event.path("type").asString()).isEqualTo("message.created");
                assertThat(event.at("/data/channel_type").asString()).isEqualTo("direct");
                assertThat(event.at("/data/message")).isEqualTo(next);
                assertThat(received.poll(300, TimeUnit.MILLISECONDS)).isNull();
            }
        } finally {
            resume.countDown();
            first.abort();
            second.abort();
        }
    }

    private void permit(String channel) {
        when(dm.peerIfAllowed("u_a", channel, ChannelPermission.WRITE))
                .thenReturn(Optional.of("u_b"));
        when(dm.peerIfAllowed("u_a", channel, ChannelPermission.READ))
                .thenReturn(Optional.of("u_b"));
        when(dm.peerIfAllowed("u_b", channel, ChannelPermission.READ))
                .thenReturn(Optional.of("u_a"));
    }

    @Test
    @DisplayName("허용된 두 사람만 일반 DM을 받고 같은 요청은 한 번만 저장한다")
    void directText() throws Exception {
        permit("dm_41");
        var received = new LinkedBlockingQueue<String>();
        var echoed = new LinkedBlockingQueue<String>();
        var outside = new LinkedBlockingQueue<String>();
        var sender = subscribe(a, echoed);
        var peer = subscribe(b, received);
        var outsider = subscribe(out, outside);
        try {
            assertThat(call(a, "dm_41", null, 200).get("direct_can_write").asBoolean()).isTrue();
            assertThat(call(b, "dm_41", null, 200).get("direct_can_write").asBoolean()).isFalse();
            assertThat(call(a, "c_41", null, 200).has("direct_can_write")).isFalse();
            var body = input("dm", "같이 시작할까요?");
            call(out, "dm_41", body, 403);
            call(b, "dm_41", body, 403);
            var saved = call(a, "dm_41", body, 201);
            assertThat(call(a, "dm_41", body, 200)).isEqualTo(saved);
            var expected = contract("websocket/direct-message.created", saved);
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS))).isEqualTo(expected);
            assertThat(json.readTree(echoed.poll(5, TimeUnit.SECONDS))).isEqualTo(expected);
            var page = call(b, "dm_41?after=0&through=1", null, 200);
            assertThat(page.at("/items/0")).isEqualTo(saved);
            when(dm.peerIfAllowed("u_b", "dm_41", ChannelPermission.READ))
                    .thenReturn(Optional.empty());
            call(a, "dm_41", input("blocked", "확인"), 403);
            call(b, "dm_41", null, 403);
            assertThat(received.poll(300, TimeUnit.MILLISECONDS)).isNull();
            assertThat(echoed).isEmpty();
            assertThat(outside).isEmpty();
            permit("dm_41");
            assertThat(call(b, "dm_41", null, 200).get("through").asString()).isEqualTo("1");
        } finally {
            sender.abort();
            peer.abort();
            outsider.abort();
        }
    }

    @Test
    @DisplayName("일일 회원 세션 ID 갱신 뒤에도 기존 소켓에서 초대를 받고 로그아웃하면 전달을 멈춘다")
    void renewDirect() throws Exception {
        permit("dm_41");
        String cookie = expiringSession(sessions);
        var received = new LinkedBlockingQueue<String>();
        var socket = subscribe(cookie, received);
        try {
            var request =
                    HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/v1/me"))
                            .header("Cookie", "SESSION=" + cookie)
                            .build();
            var response = http.send(request, HttpResponse.BodyHandlers.discarding());
            assertThat(response.statusCode()).isEqualTo(200);
            String renewed =
                    response.headers().allValues("set-cookie").stream()
                            .filter(value -> value.startsWith("SESSION="))
                            .findFirst()
                            .orElseThrow()
                            .split(";", 2)[0]
                            .substring("SESSION=".length());
            assertThat(renewed).isNotEqualTo(cookie);
            String id =
                    new String(
                            Base64.getDecoder().decode(renewed),
                            java.nio.charset.StandardCharsets.UTF_8);
            ids.add(id);
            invites.send(invitation("dm_41", UUID.randomUUID(), "inv_renew"));
            assertThat(received.poll(5, TimeUnit.SECONDS)).contains("inv_renew");
            sessions.deleteById(id);
            call(a, "dm_41", input("after", "종료 후"), 201);
            assertThat(received.poll(500, TimeUnit.MILLISECONDS)).isNull();
        } finally {
            socket.abort();
        }
    }

    private <S extends Session> String expiringSession(SessionRepository<S> repo) {
        String cookie = login(repo, "u_b");
        var session = repo.findById(ids.getLast());
        session.setAttribute("id_changed_at", 0L);
        repo.save(session);
        return cookie;
    }

    @Test
    @DisplayName("초대는 같은 트랜잭션에서 저장하고 재시도와 멘션 모양의 방 이름에도 DM으로 한 번만 보낸다")
    void inviteDelivery() throws Exception {
        permit("dm_41");
        var received = new LinkedBlockingQueue<String>();
        var outsider = new LinkedBlockingQueue<String>();
        var ws = subscribe(b, received);
        var outside = subscribe(out, outsider);
        try {
            var cmd = invitation("dm_41", UUID.randomUUID(), "inv_1");
            tx.executeWithoutResult(status -> {
                invites.send(cmd);
                status.setRollbackOnly();
            });
            assertThat(call(b, "dm_41", null, 200).get("items").size()).isZero();
            var all =
                    java.util.stream.IntStream.range(0, 6)
                            .mapToObj(i -> CompletableFuture.supplyAsync(() -> invites.send(cmd)))
                            .toList()
                            .stream()
                            .map(CompletableFuture::join)
                            .toList();
            assertThat(all).filteredOn(RoomInviteMessages.Result::created).hasSize(1);
            var saved = all.getFirst().message();
            assertThat(all).extracting(RoomInviteMessages.Result::message).containsOnly(saved);
            assertThat(saved.channelSeq()).isEqualTo("1");
            var event = json.readTree(received.poll(5, TimeUnit.SECONDS));
            var message = event.at("/data/message");
            assertThat(event).isEqualTo(contract("websocket/room-invite.created", message));
            assertThat(event.toString())
                    .doesNotContain("invite_code", "invite_url", "request_id", "room_token");
            assertThat(call(b, "dm_41?after=0&through=1", null, 200).at("/items/0"))
                    .isEqualTo(message);
            call(out, "dm_41", null, 403);
            assertThat(received.poll(500, TimeUnit.MILLISECONDS)).isNull();
            assertThat(outsider).isEmpty();
        } finally {
            ws.abort();
            outside.abort();
        }
    }

    @Test
    @DisplayName("새 멤버가 들어오면 고른 채널에 환영 글을 한 번만 저장해 읽을 수 있는 사람에게 보내고 멘션 알림은 만들지 않는다")
    void welcomesNewMember() throws Exception {
        String text = "편하게 인사하고 파티를 찾아 보세요!";
        db.sql(
                        "UPDATE servers SET visibility='public',welcome_channel_id='c_41',welcome_text=? WHERE server_id='s_41'")
                .param(text)
                .update();
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(b, received);
        try {
            for (int expected : List.of(201, 200)) assertThat(join(out)).isEqualTo(expected);
            var event = json.readTree(received.poll(5, TimeUnit.SECONDS));
            var message = event.at("/data/message");
            assertThat(event).isEqualTo(contract("websocket/member-joined.created", message));
            var page = call(out, "c_41", null, 200);
            assertThat(page.get("items").size()).isEqualTo(1);
            assertThat(page.at("/items/0")).isEqualTo(message);

            // 환영 글은 들어온 사람도 고치거나 지울 수 없다.
            String id = message.get("message_id").asString();
            change(out, "c_41", id, "바꾼 문구", 404);
            change(out, "c_41", id, null, 404);

            // 나갔다가 다시 들어오면 새로 환영한다. 문구에 멘션 모양이 있어도 알림을 보내지 않는다.
            db.sql("DELETE FROM server_members WHERE user_id='u_out'").update();
            db.sql("UPDATE servers SET welcome_text='<@u_b> 님께 인사해 주세요' WHERE server_id='s_41'")
                    .update();
            assertThat(join(out)).isEqualTo(201);
            var again = json.readTree(received.poll(5, TimeUnit.SECONDS));
            assertThat(again.at("/data/message/text").asString()).startsWith("<@u_b>");
            assertThat(received.poll(500, TimeUnit.MILLISECONDS)).isNull();

            activity.react("u_b", "c_41", id, "👍", true);
            assertThat(activity.people("u_b", "c_41", id, "👍", 0, 10).items()).hasSize(1);
            assertThatThrownBy(() -> activity.pin("u_a", "c_41", id, true))
                    .isInstanceOf(ApiException.class);
            assertThat(activity.pins("u_a", "c_41").items()).isEmpty();
        } finally {
            ws.abort();
        }
    }

    private int join(String cookie) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://127.0.0.1:" + port + "/api/v1/servers/s_41/join"))
                        .timeout(Duration.ofSeconds(10))
                        .header("Cookie", "SESSION=" + cookie)
                        .header("Content-Type", "application/json")
                        .POST(
                                HttpRequest.BodyPublishers.ofString(
                                        "{\"expected_user_id\":\"u_out\"}"))
                        .build();
        return http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    @Test
    @DisplayName("권한과 수신자 확인 전에는 발송하지 않고, 발급 정보나 대상이 바뀐 재시도는 거절한다")
    void inviteAccess() throws Exception {
        var key = UUID.randomUUID();
        var cmd = invitation("dm_41", key, "inv_1");
        assertThatThrownBy(() -> invites.send(cmd))
                .isInstanceOf(ApiException.class)
                .hasMessage("CANNOT_MESSAGE");
        when(dm.peerIfAllowed("u_a", "dm_41", ChannelPermission.WRITE))
                .thenReturn(Optional.of("u_b"));
        assertThatThrownBy(() -> invites.send(cmd)).hasMessage("CANNOT_MESSAGE");
        permit("dm_41");
        for (String invalid : List.of("..", " ", "a/b", "a b", "a\\b")) {
            assertThatThrownBy(() -> invites.send(invitation("dm_41", key, invalid)))
                    .hasMessage("INVALID_REQUEST");
        }
        assertThatThrownBy(() -> invites.send(invitation("c_41", key, "inv_1")))
                .hasMessage("CANNOT_MESSAGE");
        call(
                a,
                "c_41",
                "{\"client_message_id\":\"x\",\"text\":\"초대\",\"message_type\":\"ROOM_INVITE\",\"room_invite\":{}}",
                422);
        assertThat(invites.send(cmd).created()).isTrue();
        call(a, "dm_41", input(key.toString(), "파티에 초대했어요."), 422);
        assertThatThrownBy(() -> invites.send(invitation("dm_41", key, "inv_other")))
                .hasMessage("INVALID_REQUEST");
        assertThatThrownBy(() -> invites.send(invitation("dm_41", UUID.randomUUID(), "inv_1")))
                .hasMessage("INVALID_REQUEST");
        db.sql("INSERT INTO channels(channel_id,type) VALUES ('dm_extra','direct')").update();
        try {
            permit("dm_extra");
            assertThatThrownBy(() -> invites.send(invitation("dm_extra", key, "inv_other")))
                    .hasMessage("INVALID_REQUEST");
            assertThat(call(b, "dm_extra", null, 200).get("through").asString()).isEqualTo("0");
        } finally {
            db.sql("DELETE FROM channels WHERE channel_id='dm_extra'").update();
        }
        assertThat(call(b, "dm_41", null, 200).get("through").asString()).isEqualTo("1");
        when(dm.peerIfAllowed("u_b", "dm_41", ChannelPermission.READ)).thenReturn(Optional.empty());
        call(b, "dm_41", null, 403);
        assertThatThrownBy(() -> invites.send(cmd)).hasMessage("CANNOT_MESSAGE");
    }

    private void dm(String cookie, String method, String path, String body) throws Exception {
        var request =
                HttpRequest.newBuilder(
                                URI.create(
                                        "http://127.0.0.1:" + port + "/api/v1/dms/group_41" + path))
                        .timeout(Duration.ofSeconds(10))
                        .header("Cookie", "SESSION=" + cookie)
                        .header("Content-Type", "application/json")
                        .method(method, HttpRequest.BodyPublishers.ofString(body))
                        .build();
        assertThat(http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode() / 100)
                .isEqualTo(2);
    }

    private JsonNode next(LinkedBlockingQueue<String> events) throws Exception {
        var event = events.poll(5, TimeUnit.SECONDS);
        assertThat(event).isNotNull();
        return json.readTree(event);
    }

    @Test
    @DisplayName("그룹 글은 그때의 참여자 모두에게 한 번씩 가고 추가와 나가기를 바로 따른다")
    void groupText() throws Exception {
        db.sql("INSERT INTO channels(channel_id,type) VALUES ('group_41','group')").update();
        db.sql(
                        "INSERT INTO dm_members(channel_id,user_id) VALUES ('group_41','u_a'),('group_41','u_b')")
                .update();
        var left = new LinkedBlockingQueue<String>();
        var right = new LinkedBlockingQueue<String>();
        var third = new LinkedBlockingQueue<String>();
        var sockets = List.of(subscribe(a, left), subscribe(b, right), subscribe(out, third));
        var updated =
                json.readTree(
                        java.nio.file.Files.readString(
                                        java.nio.file.Path.of(
                                                "../contracts/websocket/dm.updated.json"))
                                .replace("c_9", "group_41"));
        try {
            call(out, "group_41", null, 403);
            call(out, "group_41", input("probe", "확인"), 403);
            var body = input("group", "넷이서 시작할까요?");
            var saved = call(a, "group_41", body, 201);
            assertThat(call(a, "group_41", body, 200)).isEqualTo(saved);
            var expected =
                    json.readTree(
                            java.nio.file.Files.readString(
                                            java.nio.file.Path.of(
                                                    "../contracts/websocket/group-message.created.json"))
                                    .replace("\"m_42\"", saved.get("message_id").toString())
                                    .replace(
                                            "2027-01-02T02:30:00Z",
                                            saved.get("created_at").asString()));
            assertThat(next(left)).isEqualTo(expected);
            assertThat(next(right)).isEqualTo(expected);
            assertThat(call(b, "group_41", null, 200).get("direct_can_write").asBoolean()).isTrue();
            assertThatThrownBy(() ->
                            invites.send(invitation("group_41", UUID.randomUUID(), "inv_group")))
                    .hasMessage("CANNOT_MESSAGE");

            dm(b, "POST", "/members", "{\"user_ids\":[\"u_out\"]}");
            for (var events : List.of(left, right, third))
                assertThat(next(events)).isEqualTo(updated);
            assertThat(call(out, "group_41", null, 200).at("/items/0")).isEqualTo(saved);

            dm(b, "DELETE", "/members/me", "");
            for (var events : List.of(left, right, third))
                assertThat(next(events)).isEqualTo(updated);
            // 멘션 모양의 글에도 멘션 이벤트를 따로 보내지 않는다.
            var after = call(out, "group_41", input("after", "나간 뒤 <@u_a> <@u_b>"), 201);
            for (var events : List.of(left, third)) {
                assertThat(next(events).at("/data/message")).isEqualTo(after);
            }
            call(b, "group_41", null, 403);
            call(b, "group_41", input("left", "나간 사람"), 403);

            String messageId = after.get("message_id").asString();
            activity.react("u_a", "group_41", messageId, "👍", true);
            for (var events : List.of(left, third))
                assertThat(next(events).get("type").asString()).isEqualTo("reaction.updated");
            activity.pin("u_out", "group_41", messageId, true);
            for (var events : List.of(left, third))
                assertThat(next(events).get("type").asString()).isEqualTo("pin.updated");
            assertThat(activity.pins("u_a", "group_41").items()).hasSize(1);
            assertThatThrownBy(() -> activity.pins("u_b", "group_41"))
                    .isInstanceOf(ApiException.class);
            assertThatThrownBy(() -> activity.react("u_b", "group_41", messageId, "👍", true))
                    .isInstanceOf(ApiException.class);

            dm(a, "PATCH", "", "{\"name\":\"주말\"}");
            for (var events : List.of(left, third)) assertThat(next(events)).isEqualTo(updated);
            assertThat(right.poll(500, TimeUnit.MILLISECONDS)).isNull();
            assertThat(left).isEmpty();
            assertThat(third).isEmpty();
        } finally {
            sockets.forEach(WebSocket::abort);
        }
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "PP41_BROWSER", matches = "1")
    @DisplayName("실제 서버와 브라우저 세 계정에서 전송·알림·복구와 위임 삭제를 확인한다")
    void browser() throws Exception {
        db.sql("INSERT INTO server_members(server_id,user_id) VALUES ('s_41','u_out')").update();
        db.sql(
                        "INSERT INTO server_custom_roles(server_id,role_id,name,color,position) VALUES ('s_41','mod','운영','#123456',1)")
                .update();
        db.sql("INSERT INTO server_custom_role_assignments VALUES ('s_41','u_out','mod')").update();
        db.sql(
                        "INSERT INTO channel_permission_settings(server_id,channel_id,is_private) VALUES ('s_41','c_41',false)")
                .update();
        db.sql(
                        """
                        INSERT INTO channel_permission_grants(server_id,channel_id,action,user_id,allowed,administrator)
                        VALUES ('s_41','c_41','read',null,true,false), ('s_41','c_41','write',null,true,false),
                               ('s_41','c_41','write','u_out',false,false)
                        """)
                .update();
        createPair();
        invites.send(
                new RoomInviteMessages.Command(
                        "dm_41", "u_a", UUID.randomUUID(), "inv_1", "r_1", "배그 스쿼드"));
        var pb =
                new ProcessBuilder("node", "integration/channel-chat.mjs")
                        .directory(new java.io.File("../frontend"))
                        .redirectErrorStream(true);
        pb.environment().put("TEST_PORT", "" + port);
        pb.environment().put("TEST_A", a);
        pb.environment().put("TEST_B", b);
        pb.environment().put("TEST_MOD", out);
        var proc = pb.start();
        try {
            assertThat(proc.waitFor(110, TimeUnit.SECONDS)).isTrue();
            assertThat(proc.exitValue())
                    .as(
                            new String(
                                    proc.getInputStream().readAllBytes(),
                                    java.nio.charset.StandardCharsets.UTF_8))
                    .isZero();
        } finally {
            proc.destroyForcibly();
        }
    }

    private String change(String cookie, String channel, String id, String text, int expected)
            throws Exception {
        var uri = request(cookie, channel, null).uri() + "/" + id;
        var builder =
                HttpRequest.newBuilder(URI.create(uri))
                        .header("Cookie", "SESSION=" + cookie)
                        .timeout(Duration.ofSeconds(10));
        if (text == null) builder.DELETE();
        else
            builder.header("Content-Type", "application/json")
                    .method(
                            "PATCH",
                            HttpRequest.BodyPublishers.ofString(
                                    json.writeValueAsString(Map.of("text", text))));
        var response = http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(expected);
        return response.body();
    }

    private boolean deleteMenu(String target) throws Exception {
        var uri = URI.create("http://127.0.0.1:" + port + "/api/v1/servers/s_41/members");
        var request = HttpRequest.newBuilder(uri).header("Cookie", "SESSION=" + b).GET().build();
        var response = http.send(request, HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(200);
        for (var member : json.readTree(response.body()).get("members")) {
            if (member.get("user_id").asString().equals(target))
                return member.get("can_delete_messages").asBoolean();
        }
        throw new AssertionError(target);
    }

    @Test
    @DisplayName("기존 소켓에서 읽기를 회수하면 새 글·멘션·편집·삭제를 받지 않고 재허용 후 다시 받는다")
    void revokedSubscriber() throws Exception {
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(b, received);
        try {
            db.sql(
                            "INSERT INTO channel_permission_settings(server_id,channel_id,is_private) VALUES ('s_41','c_41',true)")
                    .update();
            var saved = call(a, "c_41", input("hidden", "비공개 <@u_b>"), 201);
            String id = saved.get("message_id").asString();
            change(a, "c_41", id, "수정", 200);
            change(a, "c_41", id, null, 204);
            assertThat(received.poll(600, TimeUnit.MILLISECONDS)).isNull();
            db.sql("DELETE FROM channel_permission_settings WHERE channel_id='c_41'").update();
            var visible = call(a, "c_41", input("visible", "안녕 <@u_b>"), 201);
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)).at("/data/message"))
                    .isEqualTo(visible);
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)))
                    .isEqualTo(contract("websocket/mention.created", visible));
        } finally {
            ws.abort();
        }
    }

    @Test
    @DisplayName("위임과 최고 역할에 따라 동급·하위만 삭제하며 읽기·위임 회수 직후 거절한다")
    void delegatedDelete() throws Exception {
        db.sql("INSERT INTO server_members(server_id,user_id) VALUES ('s_41','u_out')").update();
        db.sql(
                        """
                        INSERT INTO server_custom_roles(server_id,role_id,name,color,position,manage_channels)
                        VALUES ('s_41','high','상위','#123456',1,false), ('s_41','mod','운영','#123456',2,true)
                        """)
                .update();
        db.sql("INSERT INTO server_custom_role_assignments VALUES ('s_41','u_b','mod')").update();
        String owner = call(a, "c_41", input("owner", "보호"), 201).get("message_id").asString();
        String id = call(out, "c_41", input("peer", "동급"), 201).get("message_id").asString();
        String lower = call(out, "c_41", input("lower", "일반"), 201).get("message_id").asString();
        db.sql("INSERT INTO server_role_delegations VALUES ('s_41','mod','manage_server')")
                .update();
        assertThat(deleteMenu("u_out")).isFalse();
        change(b, "c_41", id, null, 403);
        db.sql("INSERT INTO server_role_delegations VALUES ('s_41','mod','manage_messages')")
                .update();
        assertThat(deleteMenu("u_a")).isFalse();
        change(b, "c_41", owner, null, 403);
        change(b, "c_41", id, "남의 글", 403);
        assertThat(deleteMenu("u_out")).isTrue();
        change(b, "c_41", lower, null, 204);
        db.sql(
                        "INSERT INTO server_custom_role_assignments VALUES ('s_41','u_out','high'), ('s_41','u_out','mod')")
                .update();
        assertThat(deleteMenu("u_out")).isFalse();
        change(b, "c_41", id, null, 403);
        db.sql(
                        "DELETE FROM server_custom_role_assignments WHERE server_id='s_41' AND role_id='high'")
                .update();
        assertThat(deleteMenu("u_out")).isTrue();
        db.sql(
                        "DELETE FROM server_role_delegations WHERE server_id='s_41' AND action='manage_messages'")
                .update();
        change(b, "c_41", id, null, 403);
        db.sql("INSERT INTO server_role_delegations VALUES ('s_41','mod','manage_messages')")
                .update();
        db.sql(
                        "INSERT INTO channel_permission_settings(server_id,channel_id,is_private) VALUES ('s_41','c_41',true)")
                .update();
        change(b, "c_41", id, null, 403);
        db.sql("DELETE FROM channel_permission_settings WHERE channel_id='c_41'").update();
        change(b, "c_41", id, null, 204);
        assertThat(
                        db.sql(
                                        "SELECT count(*) FROM pending_message_deletions WHERE actor_user_id='u_b' AND target_user_id='u_out'")
                                .query(Integer.class)
                                .single())
                .isEqualTo(2);
    }

    @Test
    @DisplayName("편집과 삭제는 권한을 다시 확인하고 변경을 한 번만 알리며 원문은 만료 시 정리한다")
    void mutations() throws Exception {
        var saved = call(a, "c_41", input("edit", "처음"), 201);
        String id = saved.get("message_id").asString();
        change(b, "c_41", id, "타인", 403);
        change(b, "c_41", id, null, 403);
        change(out, "c_41", id, null, 403);
        change(a, "c_42", id, null, 404);
        change(a, "c_41", id, "  ", 422);
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(b, received);
        try {
            var updated = json.readTree(change(a, "c_41", id, "수정 <@u_b>", 200));
            var event = json.readTree(received.poll(5, TimeUnit.SECONDS));
            assertThat(event.at("/data/message")).isEqualTo(updated);
            assertThat(event)
                    .isEqualTo(
                            json.readTree(
                                    contract("websocket/message.updated", saved)
                                            .toString()
                                            .replace(
                                                    "2027-01-02T00:00:00Z",
                                                    updated.get("edited_at").asString())));
            assertThat(call(b, "c_41", null, 200).at("/items/0")).isEqualTo(updated);
            assertThat(change(a, "c_41", id, null, 204)).isEmpty();
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)))
                    .isEqualTo(contract("websocket/message.deleted", saved));
            change(a, "c_41", id, null, 404);
            change(a, "c_41", id, "복원", 404);
            call(a, "c_41", input("edit", "처음"), 404);
            assertThat(call(b, "c_41", null, 200).get("items").size()).isZero();
            assertThat(
                            db.sql(
                                            "SELECT count(*) FROM messages m JOIN deleted_message_contents d USING(message_id) JOIN pending_message_deletions p USING(message_id) WHERE message_id=? AND m.body IS NULL AND d.body=? AND d.expires_at=m.deleted_at+interval '720 hours' AND p.actor_user_id=p.target_user_id")
                                    .params(id, "수정 <@u_b>")
                                    .query(Integer.class)
                                    .single())
                    .isOne();
            db.sql("UPDATE deleted_message_contents SET expires_at=now() WHERE message_id=?")
                    .param(id)
                    .update();
            messages.purgeExpired();
            assertThat(
                            db.sql(
                                            "SELECT count(*) FROM deleted_message_contents WHERE message_id=?")
                                    .param(id)
                                    .query(Integer.class)
                                    .single())
                    .isZero();
        } finally {
            ws.abort();
        }
        var target = call(b, "c_41", input("other", "삭제 대상"), 201);
        change(a, "c_41", target.get("message_id").asString(), null, 204);
    }

    @Test
    @DisplayName("차단된 DM은 편집을 거절하지만 본인 삭제를 상대에게 반영하고 감사 대상에서 제외한다")
    void blockedDelete() throws Exception {
        permit("dm_41");
        var saved = call(a, "dm_41", input("dm", "이전"), 201);
        String id = saved.get("message_id").asString();
        when(dm.peerIfAllowed("u_a", "dm_41", ChannelPermission.WRITE))
                .thenReturn(Optional.empty());
        change(a, "dm_41", id, "변경", 403);
        change(b, "dm_41", id, null, 403);
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(b, received);
        try {
            change(a, "dm_41", id, null, 204);
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)).get("type").asString())
                    .isEqualTo("message.deleted");
            assertThat(
                            db.sql(
                                            "SELECT count(*) FROM pending_message_deletions WHERE message_id=?")
                                    .param(id)
                                    .query(Integer.class)
                                    .single())
                    .isZero();
        } finally {
            ws.abort();
        }
    }

    @Test
    @DisplayName("삭제 트랜잭션을 되돌리면 원문만 남고 보관본과 감사 전달 대기 및 소켓 이벤트는 남지 않는다")
    void deleteRollback() throws Exception {
        var saved = call(b, "c_41", input("rollback", "유지"), 201);
        var id = saved.get("message_id").asString();
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(a, received);
        try {
            tx.executeWithoutResult(status -> {
                service.delete("u_a", "c_41", id);
                status.setRollbackOnly();
            });
            assertThat(call(a, "c_41", null, 200).at("/items/0")).isEqualTo(saved);
            assertThat(
                            db.sql(
                                            "SELECT message_id FROM deleted_message_contents WHERE message_id=? UNION ALL SELECT message_id FROM pending_message_deletions WHERE message_id=?")
                                    .params(id, id)
                                    .query(String.class)
                                    .list())
                    .isEmpty();
            assertThat(received.poll(300, TimeUnit.MILLISECONDS)).isNull();
            change(a, "c_41", id, null, 204);
            assertThat(json.readTree(received.poll(5, TimeUnit.SECONDS)).get("type").asString())
                    .isEqualTo("message.deleted");
        } finally {
            ws.abort();
        }
    }

    @Autowired MessageActivity activity;

    @Test
    @DisplayName("반응 재시도와 취소는 사용자별로 분리하고 외부인은 참여자를 볼 수 없다")
    void reactions() throws Exception {
        String id = call(a, "c_41", input("r", "모여요"), 201).get("message_id").asString();
        for (int i = 0; i < 2; i++) activity.react("u_a", "c_41", id, "👍", true);
        activity.react("u_b", "c_41", id, "👍", true);
        activity.react("u_b", "c_41", id, "❤", true);
        assertThat(activity.people("u_b", "c_41", id, "👍", 0, 1).more()).isTrue();
        assertThatThrownBy(() -> activity.people("u_out", "c_41", id, "👍", 0, 5))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> activity.react("u_a", "c_42", id, "👍", true))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> activity.react("u_a", "c_41", id, "🔥", true))
                .isInstanceOf(ApiException.class);
        activity.react("u_a", "c_41", id, "👍", false);
        activity.react("u_a", "c_41", id, "👍", false);
        assertThat(
                        service.list("u_a", "c_41", null, null, null, 20, null, false)
                                .items()
                                .getFirst()
                                .reactions())
                .containsExactly(
                        new MessageReaction("👍", 1, false), new MessageReaction("❤️", 1, false));
        assertThat(
                        service.list("u_b", "c_41", null, null, null, 20, null, false)
                                .items()
                                .getFirst()
                                .reactions()
                                .getFirst()
                                .mine())
                .isTrue();
    }

    @Test
    @DisplayName("고정 권한, 중복, 해제 이력과 원문 삭제를 한 대화에서 확인한다")
    void pinHistory() throws Exception {
        String id = call(a, "c_41", input("p", "공지"), 201).get("message_id").asString();
        assertThatThrownBy(() -> activity.pin("u_b", "c_41", id, true))
                .isInstanceOf(ApiException.class);
        activity.pin("u_a", "c_41", id, true);
        activity.pin("u_a", "c_41", id, true);
        var notice =
                service.list("u_b", "c_41", null, null, null, 20, null, false).items().getFirst();
        assertThat(notice.pinNotice().targetId()).isEqualTo(id);
        assertThatThrownBy(() -> activity.pin("u_a", "c_41", notice.messageId(), true))
                .isInstanceOf(ApiException.class);
        assertThat(activity.pins("u_b", "c_41").items()).hasSize(1);
        activity.pin("u_a", "c_41", id, false);
        assertThat(
                        service.list("u_b", "c_41", null, null, null, 20, null, false)
                                .items()
                                .getFirst()
                                .pinNotice()
                                .released())
                .isTrue();
        activity.pin("u_a", "c_41", id, true);
        assertThat(call(a, "c_41", null, 200).get("items").size()).isEqualTo(3);
        service.delete("u_a", "c_41", id);
        assertThat(activity.pins("u_a", "c_41").items()).isEmpty();
        assertThat(call(a, "c_41", null, 200).get("items").size()).isZero();
    }

    @Test
    @DisplayName("아홉 건에서 서로 다른 두 글을 동시에 고정해도 열 건을 넘지 않는다")
    void pinLimit() throws Exception {
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < 11; i++) {
            String id = call(a, "c_41", input("pin" + i, "공지"), 201).get("message_id").asString();
            ids.add(id);
            if (i < 9) activity.pin("u_a", "c_41", id, true);
        }
        try (var pool = Executors.newFixedThreadPool(2)) {
            var results =
                    ids.subList(9, 11).stream()
                            .map(id ->
                                    pool.submit(() -> {
                                        try {
                                            activity.pin("u_a", "c_41", id, true);
                                            return true;
                                        } catch (ApiException ex) {
                                            return false;
                                        }
                                    }))
                            .toList();
            assertThat(results.getFirst().get()).isNotEqualTo(results.getLast().get());
        }
        assertThat(activity.pins("u_a", "c_41").items()).hasSize(10);
    }

    @Test
    @DisplayName("차단된 DM에서 새 반응과 고정만 막고 이전 선택을 해제한다")
    void blockedActivity() throws Exception {
        createPair();
        String id = call(a, "dm_41", input("block", "안녕"), 201).get("message_id").asString();
        activity.react("u_b", "dm_41", id, "👍", true);
        activity.pin("u_a", "dm_41", id, true);
        setBlocked(true);
        try {
            for (String user : List.of("u_a", "u_b")) {
                assertThatThrownBy(() -> activity.react(user, "dm_41", id, "✅", true))
                        .isInstanceOf(ApiException.class);
                assertThatThrownBy(() -> activity.pin(user, "dm_41", id, true))
                        .isInstanceOf(ApiException.class);
            }
            activity.react("u_b", "dm_41", id, "👍", false);
            activity.pin("u_b", "dm_41", id, false);
            assertThat(activity.pins("u_a", "dm_41").items()).isEmpty();
        } finally {
            setBlocked(false);
        }
    }

    @Test
    @DisplayName("공지는 읽기만 가능한 회원도 반응하며 고정은 별도 위임을 회수하면 거절된다")
    void delegatedPin() throws Exception {
        String id = call(a, "c_42", input("announcement", "안내"), 201).get("message_id").asString();
        activity.react("u_b", "c_42", id, "✅", true);
        db.sql(
                        "INSERT INTO server_custom_roles(server_id,role_id,name,color,position) VALUES ('s_41','r_p','공지 담당','#121212',1)")
                .update();
        db.sql("INSERT INTO server_custom_role_assignments VALUES ('s_41','u_b','r_p')").update();
        db.sql("INSERT INTO server_role_delegations VALUES ('s_41','r_p','manage_messages')")
                .update();
        assertThat(activity.pins("u_b", "c_42").canPin()).isFalse();
        db.sql("INSERT INTO server_role_delegations VALUES ('s_41','r_p','pin_messages')").update();
        activity.pin("u_b", "c_42", id, true);
        db.sql(
                        "DELETE FROM server_role_delegations WHERE server_id='s_41' AND action='pin_messages'")
                .update();
        assertThatThrownBy(() -> activity.pin("u_b", "c_42", id, false))
                .isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("인용은 편집과 삭제를 따르고 삭제한 원문의 기존 스레드는 유지한다")
    void threaded() throws Exception {
        var root = call(a, "c_41", input("root", "원문"), 201).get("message_id").asString();
        var reply =
                json.writeValueAsString(
                        Map.of("client_message_id", "r", "reply_to_id", root, "text", "답장"));
        var thread =
                json.writeValueAsString(
                        Map.of("client_message_id", "t", "thread_root_id", root, "text", "스레드"));
        call(a, "c_42", reply, 404);
        call(b, "c_41", reply, 201);
        call(b, "c_41", reply, 200);
        var id = call(b, "c_41", thread, 201).get("message_id").asString();
        call(b, "c_41", thread.replace(root, id).replace("\"t\"", "\"new\""), 404);
        change(a, "c_41", root, "수정", 200);
        var page = call(a, "c_41", null, 200);
        assertThat(page.get("items").size()).isEqualTo(2);
        assertThat(page.at("/items/0/quote/text").asString()).isEqualTo("수정");
        assertThat(page.at("/items/1/reply_count").asInt()).isOne();
        change(a, "c_41", root, null, 204);
        var removed = call(a, "c_41", null, 200);
        assertThat(removed.at("/items/0").has("quote")).isFalse();
        assertThat(removed.at("/items/1/deleted").asBoolean()).isTrue();
        assertThat(removed.at("/items/1/author/user_id").asString()).isNotEqualTo("u_a");
        call(b, "c_41", thread.replace("\"t\"", "\"next\""), 201);
        assertThat(call(a, "c_41?thread_root_id=" + root, null, 200).get("items").size())
                .isEqualTo(2);
        org.junit.jupiter.api.Assertions.assertThrows(
                com.pingpong.api.common.error.ApiException.class,
                () -> service.share("u_a", "c_41", id));
        var shared = service.share("u_b", "c_41", id);
        assertThat(service.share("u_b", "c_41", id).channelSeq()).isEqualTo(shared.channelSeq());
        assertThat(call(a, "c_41?after=4", null, 200).at("/items/0/message_id").asString())
                .isEqualTo(id);
        change(b, "c_41", id, null, 204);
        change(
                b,
                "c_41",
                call(a, "c_41?thread_root_id=" + root, null, 200)
                        .at("/items/0/message_id")
                        .asString(),
                null,
                204);
        assertThat(call(a, "c_41", null, 200).get("items").size()).isOne();
    }

    @Test
    @DisplayName("전체 멘션 제한은 코드 예시를 제외하고 역할 멘션은 발송 당시 구성원만 받는다")
    void mentionTypes() throws Exception {
        db.sql("UPDATE servers SET allow_everyone=false WHERE server_id='s_41'").update();
        call(b, "c_41", input("denied", "@everyone"), 403);
        call(b, "c_41", input("code", "`@everyone`"), 201);
        call(a, "c_41", input("owner", "@everyone"), 201);
        db.sql(
                        "INSERT INTO server_custom_roles(server_id,role_id,name,color,position) VALUES ('s_41','r_team','팀','#123456',1)")
                .update();
        db.sql("INSERT INTO server_custom_role_assignments VALUES ('s_41','u_b','r_team')")
                .update();
        call(a, "c_41", input("role", "<@&r_team>"), 201);
        db.sql("DELETE FROM server_custom_role_assignments WHERE server_id='s_41'").update();
        assertThat(call(b, "c_41", null, 200).at("/items/0/role_mention").asBoolean()).isTrue();
        assertThat(call(a, "c_41", null, 200).at("/items/0").has("role_mention")).isFalse();
    }

    @Test
    @DisplayName("전송 시 공유와 사후 공유는 중복을 막고 사후 공유는 새 글 알림을 보내지 않는다")
    void shareDelivery() throws Exception {
        String root = call(a, "c_41", input("origin", "모집"), 201).get("message_id").asString();
        var together =
                Map.of(
                        "client_message_id",
                        "both",
                        "thread_root_id",
                        root,
                        "text",
                        "참여",
                        "share_to_channel",
                        true);
        var shared = call(a, "c_41", json.writeValueAsString(together), 201);
        assertThat(shared.get("shared").asBoolean()).isTrue();
        call(a, "c_41", json.writeValueAsString(together), 200);
        call(
                a,
                "c_41",
                json.writeValueAsString(
                        Map.of("client_message_id", "both", "thread_root_id", root, "text", "참여")),
                422);
        String id =
                call(
                                b,
                                "c_41",
                                json.writeValueAsString(
                                        Map.of(
                                                "client_message_id",
                                                "later",
                                                "thread_root_id",
                                                root,
                                                "text",
                                                "<@u_a>")),
                                201)
                        .get("message_id")
                        .asString();
        var received = new LinkedBlockingQueue<String>();
        var ws = subscribe(a, received);
        try {
            var put =
                    HttpRequest.newBuilder(
                                    URI.create(
                                            request(b, "c_41", null).uri() + "/" + id + "/share"))
                            .header("Cookie", "SESSION=" + b)
                            .PUT(HttpRequest.BodyPublishers.noBody())
                            .build();
            for (int i = 0; i < 2; i++) {
                var response = http.send(put, HttpResponse.BodyHandlers.ofString());
                assertThat(response.statusCode()).isEqualTo(200);
                assertThat(json.readTree(response.body()).get("thread_seq").asString())
                        .isEqualTo("3");
            }
            var event = json.readTree(received.poll(5, TimeUnit.SECONDS));
            assertThat(event.get("type").asString()).isEqualTo("thread.shared");
            assertThat(event.at("/data/message/channel_seq").asString()).isEqualTo("4");
            assertThat(received.poll(300, TimeUnit.MILLISECONDS)).isNull();
        } finally {
            ws.abort();
        }
    }
}
