package com.pingpong.api.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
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
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "pingpong.channel-permissions.enabled=true",
            "server.address=127.0.0.1",
            "spring.web.resources.static-locations=file:../frontend/dist/"
        })
@Import(TestcontainersConfiguration.class)
class ChannelPermissionApiTests {
    static final String CHANNEL = "c_104";
    static final String PATH = "/api/v1/channels/c_104/permissions";
    @LocalServerPort int port;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;
    @Autowired SessionRepository<?> sessions;
    @Autowired JsonMapper json;
    private final HttpClient http = HttpClient.newHttpClient();
    private final List<String> ids = new ArrayList<>();
    private String owner, member, admin, other;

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
                            """
                            INSERT INTO users(user_id,nickname,tag) VALUES ('owner_104','주인','0104'), ('member_104','멤버','0105'),
                                ('admin_104','운영자','0106'),('other_104','이웃','0107')
                            """)
                    .update();
            db.sql(
                            "INSERT INTO servers(server_id,name,owner_user_id) VALUES ('s_104','연습','owner_104'), ('s_105','이웃','other_104')")
                    .update();
            db.sql(
                            """
                            INSERT INTO server_members(server_id,user_id) VALUES ('s_104','owner_104'),('s_104','member_104'),
                            ('s_104','admin_104'),('s_105','other_104')
                            """)
                    .update();
            db.sql(
                            "INSERT INTO server_member_roles(server_id,user_id,role_id) VALUES ('s_104','admin_104','admin')")
                    .update();
            db.sql(
                            """
                            INSERT INTO channels(channel_id,server_id,name,type) VALUES ('c_104','s_104','일반','text'), ('notice_104','s_104','공지','announcement'),
                                ('voice_104','s_104','음성','voice'), ('dm_104',null,null,'direct'),('group_104',null,null,'group')
                            """)
                    .update();
            db.sql(
                            """
                            INSERT INTO server_custom_roles(server_id,role_id,name,color,position)
                              VALUES ('s_104','role_104','연습','#123456',1),('s_105','role_105','별도','#123456',1)
                            """)
                    .update();
            db.sql(
                            "INSERT INTO server_custom_role_assignments(server_id,user_id,role_id) VALUES ('s_104','member_104','role_104')")
                    .update();
        });
        owner = login(sessions, "owner_104");
        member = login(sessions, "member_104");
        admin = login(sessions, "admin_104");
        other = login(sessions, "other_104");
    }

    @AfterEach
    void cleanup() {
        http.shutdownNow();
        ids.forEach(sessions::deleteById);
        tx.executeWithoutResult(status -> {
            db.sql(
                            "DELETE FROM channels WHERE server_id='s_104' OR channel_id IN ('dm_104','group_104')")
                    .update();
            db.sql("DELETE FROM server_members WHERE server_id IN ('s_104','s_105')").update();
            db.sql("DELETE FROM servers WHERE server_id IN ('s_104','s_105')").update();
            db.sql(
                            "DELETE FROM users WHERE user_id IN ('owner_104','member_104','admin_104','other_104')")
                    .update();
        });
    }

    private String fixture(String name) throws Exception {
        return Files.readString(
                Path.of("../contracts/server/channel-permissions." + name + ".json"));
    }

    private HttpRequest request(String cookie, String path, String body) {
        var req =
                HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                        .timeout(Duration.ofSeconds(12));
        if (cookie != null) req.header("Cookie", "SESSION=" + cookie);
        if (body != null)
            req.header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(body));
        return req.build();
    }

    private JsonNode call(String cookie, String path, String body, int expected) throws Exception {
        var response = http.send(request(cookie, path, body), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(expected);
        return json.readTree(response.body());
    }

    private JsonNode get() throws Exception {
        return call(owner, PATH, null, 200);
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "PP104_BROWSER", matches = "1")
    @DisplayName("소유자 화면에서 설정한 권한과 충돌 복구를 세 계정의 실제 요청으로 확인한다")
    void browser() throws Exception {
        var pb =
                new ProcessBuilder("node", "integration/channel-permissions.mjs")
                        .directory(new java.io.File("../frontend"))
                        .redirectErrorStream(true);
        pb.environment().put("TEST_PORT", Integer.toString(port));
        pb.environment().put("TEST_OWNER", owner);
        pb.environment().put("TEST_MEMBER", member);
        pb.environment().put("TEST_ADMIN", admin);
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

    @Test
    @DisplayName("계약 예시로 전체 교체하고 같은 세션에서 비공개 초기화와 읽기 회수를 확인한다")
    void roundTrip() throws Exception {
        var original = get();
        assertThat(original.path("configured").asBoolean()).isFalse();
        assertThat(original.path("is_private").isBoolean()).isTrue();
        var actual = call(owner, PATH, fixture("request"), 200);
        assertThat(actual).isEqualTo(json.readTree(fixture("response")));
        assertThat(get()).isEqualTo(actual);
        String messages = "/api/v1/channels/c_104/messages";
        call(member, messages, null, 200);
        call(admin, messages, null, 200);
        var cleared = call(owner, PATH, fixture("reset.request"), 200);
        assertThat(cleared.path("configured").asBoolean()).isTrue();
        assertThat(cleared.path("is_private").asBoolean()).isTrue();
        assertThat(cleared.path("rules").size()).isZero();
        call(member, messages, null, 403);
        call(admin, messages, null, 403);
        call(owner, messages, null, 200);
        assertThat(call(owner, PATH, fixture("request"), 409).path("code").asString())
                .isEqualTo("CHANNEL_PERMISSIONS_CHANGED");
        assertThat(get()).isEqualTo(cleared);
    }

    @Test
    @DisplayName("비회원·관리자·일반 멤버와 DM·없는 채널은 읽기와 쓰기를 거절한다")
    void denied() throws Exception {
        for (var body : new String[] {null, fixture("request")}) {
            call(null, PATH, body, 401);
            for (var who : List.of(member, admin, other)) call(who, PATH, body, 403);
            for (var id : List.of("dm_104", "group_104", "missing"))
                call(owner, PATH.replace(CHANNEL, id), body, 403);
        }
        assertThat(get().path("configured").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("일반 채널도 개인 쓰기 거부만 저장하면 소유자만 읽고 초기화하면 기본 읽기가 복구된다")
    void replaceWithoutReadGrants() throws Exception {
        String messages = "/api/v1/channels/c_104/messages";
        var initial = get();
        call(member, messages, null, 200);
        call(admin, messages, null, 200);
        var request =
                """
                {"operation":"replace","version":"%s","is_private":false,"rules":[
                  {"action":"write","audience":"user","target_id":"member_104","allowed":false}
                ]}
                """
                        .formatted(initial.path("version").asString());
        var saved = call(owner, PATH, request, 200);
        assertThat(saved.path("configured").asBoolean()).isTrue();
        assertThat(saved.path("is_private").asBoolean()).isFalse();
        assertThat(saved.path("rules").size()).isEqualTo(1);
        call(member, messages, null, 403);
        call(admin, messages, null, 403);
        call(owner, messages, null, 200);
        assertThat(call(owner, PATH, reset(saved), 200)).isEqualTo(initial);
        call(member, messages, null, 200);
        call(admin, messages, null, 200);
    }

    @Test
    @DisplayName("공지에서 빈 목록과 초기화는 다르며 초기화 후 일반 멤버의 읽기가 복구된다")
    void resetNotice() throws Exception {
        var path = PATH.replace(CHANNEL, "notice_104");
        var initial = call(owner, path, null, 200);
        var empty = call(owner, path, replace(initial, false), 200);
        assertThat(empty.path("configured").asBoolean()).isTrue();
        call(member, "/api/v1/channels/notice_104/messages", null, 403);
        assertThat(call(owner, path, reset(empty), 200)).isEqualTo(initial);
        call(member, "/api/v1/channels/notice_104/messages", null, 200);
    }

    private String replace(JsonNode settings, boolean hidden) {
        return """
        {"operation":"replace","version":"%s","is_private":%s,"rules":[]}
        """
                .formatted(settings.path("version").asString(), hidden);
    }

    private String reset(JsonNode settings) {
        return """
        {"operation":"reset","version":"%s"}
        """
                .formatted(settings.path("version").asString());
    }

    @Test
    @DisplayName("같은 버전으로 동시에 저장하면 하나만 반영되고 나머지는 충돌한다")
    void concurrent() throws Exception {
        var state = get();
        var results =
                List.of(true, false).stream()
                        .map(hidden ->
                                http.sendAsync(
                                        request(owner, PATH, replace(state, hidden)),
                                        HttpResponse.BodyHandlers.ofString()))
                        .toList()
                        .stream()
                        .map(CompletableFuture::join)
                        .toList();
        assertThat(results)
                .extracting(HttpResponse::statusCode)
                .containsExactlyInAnyOrder(200, 409);
        assertThat(get())
                .isEqualTo(
                        json.readTree(
                                results.stream()
                                        .filter(r -> r.statusCode() == 200)
                                        .findFirst()
                                        .orElseThrow()
                                        .body()));
    }

    @Test
    @DisplayName("유효하지 않은 요청은 422이며 기존 비공개 여부와 규칙을 그대로 보존한다")
    void invalidRequest() throws Exception {
        var saved = call(owner, PATH, fixture("request"), 200);
        var base = replace(saved, true);
        var rule =
                """
                {"action":"read","audience":"user","target_id":"member_104","allowed":true}
                """
                        .trim();
        var sample = base.replace("[]", "[" + rule + "]");
        for (var bad :
                List.of(
                        "{}",
                        "null",
                        "[]",
                        base.replace("true", "1"),
                        base.replace("true", "null"),
                        base.replace("[]", "null"),
                        base.replace("[]", "[null]"),
                        base.replace("replace", "reset"),
                        base.replace("rules", "entries"),
                        base.replace("version", "ignored"),
                        base.replace("[]", "[" + rule + "," + rule + "]"),
                        sample.replace("read", "speak"),
                        sample.replace("read", "connect"),
                        sample.replace("user", "admin"),
                        sample.replace("member_104", "other_104"),
                        sample.replace("member_104", "role_105").replace("user", "role"),
                        sample.replace("user", "everyone").replace("\"member_104\"", "null"),
                        sample.replace("member_104", " "),
                        sample.replace("member_104", "missing"),
                        sample.replace("allowed", "allow"),
                        sample.replace("true", "\"true\""),
                        sample.replace("\"allowed\":true", "\"allowed\":1"),
                        sample.replace("\"member_104\"", "null"))) {
            assertThat(call(owner, PATH, bad, 422).path("code").asString())
                    .isEqualTo("INVALID_REQUEST");
        }
        assertThat(get()).isEqualTo(saved);
    }

    @Test
    @DisplayName("삭제한 역할과 탈퇴한 멤버의 예전 권한은 오래된 교체 요청으로 복구할 수 없다")
    void cascadeChangesVersion() throws Exception {
        var saved = call(owner, PATH, fixture("request"), 200);
        db.sql("DELETE FROM server_custom_roles WHERE server_id='s_104' AND role_id='role_104'")
                .update();
        var reduced = get();
        assertThat(reduced.path("rules").size()).isEqualTo(2);
        call(owner, PATH, reset(saved), 409);
        db.sql("DELETE FROM server_members WHERE server_id='s_104' AND user_id='member_104'")
                .update();
        call(owner, PATH, replace(reduced, false), 409);
        assertThat(get().path("rules").size()).isEqualTo(1);
    }

    @Test
    @DisplayName("조회한 뒤 역할이 삭제되면 이전 버전의 변경을 거절하고 다시 조회한 버전으로 재시도한다")
    void retryAfterRoleDeletion() throws Exception {
        call(owner, PATH, fixture("request"), 200);
        var before = get();
        db.sql("DELETE FROM server_custom_roles WHERE server_id='s_104' AND role_id='role_104'")
                .update();
        assertThat(call(owner, PATH, replace(before, true), 409).path("code").asString())
                .isEqualTo("CHANNEL_PERMISSIONS_CHANGED");
        var refreshed = get();
        assertThat(refreshed.path("rules").size()).isEqualTo(2);
        var saved = call(owner, PATH, replace(refreshed, true), 200);
        assertThat(saved.path("rules").size()).isZero();
        assertThat(saved.path("is_private").asBoolean()).isTrue();
        assertThat(get()).isEqualTo(saved);
    }

    @Test
    @DisplayName("음성 채널은 읽기 규칙만 저장하고, 쓰기 규칙은 422로 거절하며 아무것도 바꾸지 않는다")
    void voiceAcceptsReadOnly() throws Exception {
        var path = PATH.replace(CHANNEL, "voice_104");
        var original = call(owner, path, null, 200);
        assertThat(original.path("configured").asBoolean()).isFalse();
        var body =
                """
                {"operation":"replace","version":"%s","is_private":true,"rules":[
                  {"action":"%s","audience":"role","target_id":"role_104","allowed":true}]}
                """;
        var version = original.path("version").asString();
        call(owner, path, body.formatted(version, "write"), 422);
        assertThat(call(owner, path, null, 200)).isEqualTo(original);

        var saved = call(owner, path, body.formatted(version, "read"), 200);
        assertThat(saved.path("is_private").asBoolean()).isTrue();
        assertThat(saved.path("rules").size()).isOne();
        assertThat(call(owner, path, null, 200)).isEqualTo(saved);
    }

    @ParameterizedTest
    @ValueSource(strings = {"c_104", "voice_104"})
    @DisplayName("접속·발언 규칙이 이미 있는 채널은 조회·교체·초기화로 건드리지 않는다")
    void preserveVoice(String channel) throws Exception {
        var path = PATH.replace(CHANNEL, channel);
        var original = call(owner, path, null, 200);
        db.sql(
                        "INSERT INTO channel_permission_settings(server_id,channel_id,is_private) VALUES ('s_104',?,true)")
                .param(channel)
                .update();
        db.sql(
                        "INSERT INTO channel_permission_grants(server_id,channel_id,action,user_id,administrator,allowed) VALUES ('s_104',?,'speak','member_104',false,true)")
                .param(channel)
                .update();
        call(owner, path, null, 403);
        call(owner, path, reset(original), 403);
        call(owner, path, replace(original, false), 403);
        assertThat(
                        db.sql(
                                        "SELECT count(*) FROM channel_permission_grants g JOIN channel_permission_settings p USING(channel_id) WHERE g.channel_id=? AND g.action='speak' AND g.allowed AND p.is_private")
                                .param(channel)
                                .query(Integer.class)
                                .single())
                .isOne();
    }

    @Test
    @DisplayName("소유자 교체 직후 읽기와 쓰기 및 알림 설정에 같은 규칙을 적용한다")
    void notificationAndMessage() throws Exception {
        var data = fixture("request");
        var allowed = call(owner, PATH, data, 200);
        var settings = "/api/v1/me/notification-settings";
        var targets = call(member, settings, null, 200).path("targets");
        assertThat(targets.get(1).path("channel_id").asString()).isEqualTo(CHANNEL);
        assertThat(targets.get(1).path("can_write").asBoolean()).isFalse();
        var messages = "/api/v1/channels/c_104/messages";
        var send =
                HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + messages))
                        .header("Cookie", "SESSION=" + member)
                        .header("Content-Type", "application/json")
                        .POST(
                                HttpRequest.BodyPublishers.ofString(
                                        """
                                        {"text":"확인","client_message_id":"permission-check"}
                                        """))
                        .build();
        assertThat(http.send(send, HttpResponse.BodyHandlers.discarding()).statusCode())
                .isEqualTo(403);
        var updated =
                data.replace(
                                json.readTree(data).path("version").asString(),
                                allowed.path("version").asString())
                        .replace("\"allowed\": false", "\"allowed\": true");
        var saved = call(owner, PATH, updated, 200);
        assertThat(http.send(send, HttpResponse.BodyHandlers.discarding()).statusCode())
                .isEqualTo(201);
        call(owner, PATH, reset(saved), 200);
        assertThat(http.send(send, HttpResponse.BodyHandlers.discarding()).statusCode())
                .isEqualTo(403);
        assertThat(call(member, settings, null, 200).path("targets").toString())
                .doesNotContain(CHANNEL);
    }

    @Test
    @DisplayName("영민 Swagger 그룹에 채널 권한 경로와 요청·응답 필드 및 충돌 코드를 노출한다")
    void swagger() throws Exception {
        var spec = call(owner, "/v3/api-docs/room-friend-dm-file", null, 200);
        var path = spec.path("paths").path("/api/v1/channels/{channel_id}/permissions");
        assertThat(path.has("get")).isTrue();
        assertThat(path.path("put").path("responses").has("409")).isTrue();
        var schemas = spec.path("components").path("schemas");
        assertThat(schemas.path("ChannelPermissionRequest").path("properties").propertyNames())
                .contains("operation", "version", "is_private", "rules");
        assertThat(schemas.path("ChannelPermissionResponse").path("properties").propertyNames())
                .contains("channel_id", "version", "configured", "is_private", "rules");
    }
}
