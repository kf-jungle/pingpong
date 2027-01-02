package com.pingpong.api.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.pingpong.api.TestcontainersConfiguration;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** Google 자리에만 시험용 서버를 두고 가입, 로그아웃, 동의 철회를 실제 HTTP 로 확인한다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "google.client-id=test-client",
            "google.client-secret=test-secret",
            "room.web-origin=https://web.example.test/",
            "livekit.url=http://127.0.0.1:1",
            "pingpong.room.presence-interval=1h"
        })
class MemberLoginTests {
    private static final String SIGNUP = "/auth/google/signup";
    private static final FakeGoogle GOOGLE = new FakeGoogle();

    @LocalServerPort int port;
    @Autowired JsonMapper json;
    @Autowired JdbcTemplate db;
    @Autowired DataSource dataSource;

    // 같은 브라우저의 탭은 쿠키를 함께 쓰므로 클라이언트 하나로 두 탭을 나타낸다.
    private final HttpClient browser = browser();
    private final HttpClient host = browser();

    @DynamicPropertySource
    static void google(DynamicPropertyRegistry registry) {
        registry.add("google.issuer", GOOGLE::url);
        registry.add("google.authorization-uri", () -> GOOGLE.url() + "/auth");
        registry.add("google.token-uri", () -> GOOGLE.url() + "/token");
        registry.add("google.jwk-set-uri", () -> GOOGLE.url() + "/jwks");
    }

    @AfterAll
    static void stopGoogle() {
        GOOGLE.server.stop(0);
    }

    @AfterEach
    void closeBrowsers() {
        browser.close();
        host.close();
    }

    @Test
    @DisplayName("동의를 끌 때 퇴장 저장이 실패하면 동의도 켜진 채 남고 다시 끄면 함께 끝난다")
    void keepsConsentWhenLeavingFails() throws Exception {
        var userId = join(account()).required("user_id").asString();
        var room = room();
        expect(post(room.join(), example("room/invite-join")), 201);
        db.execute(
                """
                CREATE FUNCTION fail_leave() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN RAISE EXCEPTION 'test'; END $$
                """);
        db.execute(
                "CREATE TRIGGER fail_leave BEFORE UPDATE OF left_at ON participants FOR EACH ROW EXECUTE FUNCTION fail_leave()");
        try {
            assertThat(withdrawConsent().statusCode()).isEqualTo(500);
        } finally {
            db.execute("DROP FUNCTION fail_leave CASCADE");
        }
        assertThat(me().required("ai_processing").asBoolean()).isTrue();
        assertThat(activeRooms(userId)).isOne();

        assertThat(expect(withdrawConsent(), 200).required("ai_processing").asBoolean()).isFalse();
        assertThat(activeRooms(userId)).isZero();

        // 안내가 바뀌기 전에 연 화면은 버전을 보내지 않거나 예전 버전을 보낸다.
        error(send("PATCH", "/me", "{\"ai_processing\":true}"), 422, "INVALID_REQUEST");
        error(agree("account-v2"), 422, "INVALID_REQUEST");
        var consent = (ObjectNode) json.readTree(example("account/voice-consent"));
        error(send("PATCH", "/me", consent.toString()), 403, "FORBIDDEN");
        assertThat(me().required("ai_processing").asBoolean()).isFalse();
        assertThat(
                        expect(
                                        send(
                                                "PATCH",
                                                "/me",
                                                consent.put("expected_user_id", userId).toString()),
                                        200)
                                .required("ai_processing")
                                .asBoolean())
                .isTrue();

        // 예전 안내에 한 동의는 지우지 않고 다시 묻기만 한다.
        db.update(
                "UPDATE users SET ai_processing_version = 'account-v2' WHERE user_id = ?", userId);
        assertThat(me().required("ai_processing").isNull()).isTrue();
        assertThat(expect(agree("account-v6"), 200).required("ai_processing").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("다른 탭에서 다른 Google 계정으로 가입을 시작하면 먼저 연 화면으로는 가입하지 못한다")
    void rejectsSignupOfAnotherAccount() throws Exception {
        var first = account();
        var second = account();
        googleLogin(first);
        var firstForm = signupForm();
        googleLogin(second);

        error(post(SIGNUP, firstForm), 401, "LOGIN_FAILED");
        assertThat(accounts(first) + accounts(second)).isZero();

        var member = expect(post(SIGNUP, signupForm()), 201);
        assertThat(member.required("email").asString()).isEqualTo(second + "@example.com");
        assertThat(accounts(first)).isZero();
    }

    @Test
    @DisplayName("다른 탭에서 기존 회원으로 로그인하면 남아 있던 가입 화면이 로그인한 계정을 바꾸지 못한다")
    void rejectsSignupAfterMemberLogin() throws Exception {
        var member = account();
        var userId = join(member).required("user_id").asString();
        assertThat(post("/auth/logout", "").statusCode()).isEqualTo(204);
        var newcomer = account();
        googleLogin(newcomer);
        var oldForm = signupForm();

        googleLogin(member);
        assertThat(me().required("user_id").asString()).isEqualTo(userId);

        error(send("GET", SIGNUP, null), 401, "LOGIN_FAILED");
        error(post(SIGNUP, oldForm), 401, "LOGIN_FAILED");
        assertThat(accounts(newcomer)).isZero();
        assertThat(me().required("user_id").asString()).isEqualTo(userId);
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    @DisplayName("입장과 로그아웃이 겹치면 어느 쪽이 먼저 끝나도 방에 남지 않는다")
    void leavesNobodyWhenLogoutOverlapsEntry(boolean logoutFirst) throws Exception {
        var userId = join(account()).required("user_id").asString();
        var room = room();
        var body = example("room/invite-join");
        // 14 는 입장 잠금 번호다. 입장이 세션을 처음 확인한 뒤와 참여자를 저장하기 직전에서 각각 멈춘다.
        var lock =
                logoutFirst
                        ? "SELECT pg_advisory_xact_lock(14, hashtext('MEMBER:" + userId + "'))"
                        : "LOCK TABLE participants IN SHARE MODE";
        CompletableFuture<HttpResponse<String>> entry;
        CompletableFuture<HttpResponse<String>> logout;
        try (var held = dataSource.getConnection()) {
            held.setAutoCommit(false);
            try {
                held.createStatement().execute(lock);
                entry = sendAsync(room.join(), body);
                awaitBlocked(1);
                logout = sendAsync("/auth/logout", "");
                if (logoutFirst) {
                    assertThat(logout.join().statusCode()).isEqualTo(204);
                } else {
                    awaitBlocked(2);
                }
            } finally {
                release(held);
            }
        }
        assertThat(logout.join().statusCode()).isEqualTo(204);
        if (logoutFirst) {
            assertThat(entry.join().statusCode()).isNotEqualTo(201);
        } else {
            assertThat(entry.join().statusCode()).isEqualTo(201);
        }
        assertThat(activeRooms(userId)).isZero();
    }

    private static void release(Connection held) throws Exception {
        held.rollback();
        held.setAutoCommit(true);
    }

    private void awaitBlocked(int count) {
        await().atMost(Duration.ofSeconds(10))
                .until(() ->
                        db.queryForObject(
                                        "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
                                        Integer.class)
                                >= count);
    }

    private static HttpClient browser() {
        return HttpClient.newBuilder()
                .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                .build();
    }

    private static String account() {
        return "g" + UUID.randomUUID();
    }

    /** 가입 화면을 거쳐 회원이 된다. */
    private JsonNode join(String account) throws Exception {
        googleLogin(account);
        return expect(post(SIGNUP, signupForm()), 201);
    }

    /** Google 화면에서 계정을 고르는 단계만 건너뛰고 로그인을 끝낸다. */
    private void googleLogin(String account) throws Exception {
        var start = send("GET", "/auth/google", null);
        assertThat(start.statusCode()).isEqualTo(302);
        var asked =
                UriComponentsBuilder.fromUriString(
                                start.headers().firstValue("location").orElseThrow())
                        .build(true)
                        .getQueryParams();
        var done =
                send(
                        "GET",
                        "/auth/google/callback?state="
                                + asked.getFirst("state")
                                + "&code="
                                + account
                                + "."
                                + asked.getFirst("nonce"),
                        null);
        assertThat(done.statusCode()).isEqualTo(302);
        assertThat(done.headers().firstValue("location").orElseThrow()).doesNotContain("error=");
    }

    /** 지금 가입 대기 중인 계정의 화면에서 보내는 요청. */
    private String signupForm() throws Exception {
        var pending = expect(send("GET", SIGNUP, null), 200);
        return ((ObjectNode) json.readTree(example("account/google-signup")))
                .put("signup_id", pending.required("signup_id").asString())
                .toString();
    }

    private record Room(String id, String join) {}

    private Room room() throws Exception {
        var request = request("POST", "/rooms", example("room/create"));
        var data = expect(host.send(request, HttpResponse.BodyHandlers.ofString()), 201);
        var link = URI.create(data.required("invite_url").asString()).getPath();
        return new Room(
                data.required("room_id").asString(),
                "/invites/" + link.substring("/i/".length()) + "/join");
    }

    private HttpResponse<String> agree(String version) throws Exception {
        return send(
                "PATCH", "/me", "{\"ai_processing\":true,\"notice_version\":\"" + version + "\"}");
    }

    private HttpResponse<String> withdrawConsent() throws Exception {
        return send("PATCH", "/me", "{\"ai_processing\":false}");
    }

    private JsonNode me() throws Exception {
        return expect(send("GET", "/me", null), 200);
    }

    private int activeRooms(String userId) {
        return db.queryForObject(
                "SELECT count(*) FROM participants WHERE user_id = ? AND left_at IS NULL",
                Integer.class,
                userId);
    }

    private int accounts(String account) {
        return db.queryForObject(
                "SELECT count(*) FROM users WHERE google_sub = ?", Integer.class, account);
    }

    private static String example(String name) throws IOException {
        return Files.readString(Path.of("../contracts/" + name + ".request.json"));
    }

    private HttpRequest request(String method, String path, String body) {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1" + path))
                        .timeout(Duration.ofSeconds(20));
        if (body == null)
            return request.method(method, HttpRequest.BodyPublishers.noBody()).build();
        return request.header("Content-Type", "application/json")
                .method(method, HttpRequest.BodyPublishers.ofString(body))
                .build();
    }

    private HttpResponse<String> send(String method, String path, String body) throws Exception {
        return browser.send(request(method, path, body), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> post(String path, String body) throws Exception {
        return send("POST", path, body);
    }

    private CompletableFuture<HttpResponse<String>> sendAsync(String path, String body) {
        return browser.sendAsync(request("POST", path, body), HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode expect(HttpResponse<String> response, int status) {
        assertThat(response.statusCode()).isEqualTo(status);
        return json.readTree(response.body());
    }

    private void error(HttpResponse<String> response, int status, String code) {
        assertThat(expect(response, status).required("code").asString()).isEqualTo(code);
    }

    /** 인증 코드에 담긴 계정으로 서명한 ID 토큰을 돌려준다. 코드는 `계정.nonce` 형식이다. */
    private static final class FakeGoogle {
        private final HttpServer server;
        private final RSAKey key;

        FakeGoogle() {
            try {
                key = new RSAKeyGenerator(2048).keyID("test").generate();
                server =
                        HttpServer.create(
                                new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            } catch (IOException | JOSEException e) {
                throw new IllegalStateException(e);
            }
            server.createContext(
                    "/jwks", exchange -> reply(exchange, new JWKSet(key.toPublicJWK()).toString()));
            server.createContext("/token", this::token);
            server.start();
        }

        String url() {
            return "http://localhost:" + server.getAddress().getPort();
        }

        private void token(HttpExchange exchange) throws IOException {
            var form = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var code =
                    UriComponentsBuilder.fromUriString("?" + form)
                            .build(true)
                            .getQueryParams()
                            .getFirst("code");
            int split = code.indexOf('.');
            var account = code.substring(0, split);
            var now = Instant.now();
            var token =
                    new SignedJWT(
                            new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(),
                            new JWTClaimsSet.Builder()
                                    .issuer(url())
                                    .audience("test-client")
                                    .subject(account)
                                    .issueTime(Date.from(now))
                                    .expirationTime(Date.from(now.plusSeconds(300)))
                                    .claim("nonce", code.substring(split + 1))
                                    .claim("email", account + "@example.com")
                                    .claim("email_verified", true)
                                    .build());
            try {
                token.sign(new RSASSASigner(key));
            } catch (JOSEException e) {
                throw new IllegalStateException(e);
            }
            reply(
                    exchange,
                    """
                    {"access_token":"test","token_type":"Bearer","expires_in":300,"id_token":"%s"}
                    """
                            .formatted(token.serialize()));
        }

        private static void reply(HttpExchange exchange, String body) throws IOException {
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            try (var out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        }
    }
}
