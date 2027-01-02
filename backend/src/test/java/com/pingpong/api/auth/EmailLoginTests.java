package com.pingpong.api.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.AccountMail.Mail;
import java.io.IOException;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/** 메일 발송만 시험용으로 바꾸고 이메일 가입, 로그인, 비밀번호 찾기와 변경을 실제 HTTP 로 확인한다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "room.web-origin=https://web.example.test/",
            "livekit.url=http://127.0.0.1:1",
            "pingpong.room.presence-interval=1h"
        })
class EmailLoginTests {
    private static final String PASSWORD = "correct horse 42";
    private static final String NEW_PASSWORD = "battery staple 77";
    private static final Pattern CODE = Pattern.compile("(?m)^\\d{6}$");

    @LocalServerPort int port;
    @Autowired JsonMapper json;
    @Autowired JdbcTemplate db;
    @MockitoBean AccountMail mail;

    private final Map<String, String> inbox = new HashMap<>();
    private final HttpClient here = browser();
    private final HttpClient other = browser();
    private final HttpClient host = browser();

    @BeforeEach
    void receiveMail() {
        when(mail.send(anyString(), any()))
                .thenAnswer(call -> {
                    Supplier<Mail> content = call.getArgument(1);
                    var received = content.get();
                    if (received != null) inbox.put(call.getArgument(0), received.text());
                    return true;
                });
    }

    @AfterEach
    void closeBrowsers() {
        here.close();
        other.close();
        host.close();
    }

    @Test
    @DisplayName("웹과 같은 요청으로 인증번호를 확인하고 가입하면 공용 예시와 같은 형식으로 응답하고 바로 로그인된다")
    void signsUpWithCode() throws Exception {
        var email = address();
        var ask = form("email-code", Map.of("email", email, "purpose", "signup"));
        var asked = expect(post(here, "/auth/email/code", ask), 202);
        sameShape(asked, "email-code");
        assertThat(Instant.parse(asked.required("expires_at").asString()))
                .isBetween(Instant.now().plusSeconds(540), Instant.now().plusSeconds(600));
        error(post(here, "/auth/email/code", ask), 429, "TOO_MANY_REQUESTS");

        var code = receivedCode(email);
        var wrong = form("email-verify", Map.of("email", email, "code", otherThan(code)));
        error(post(here, "/auth/email/verify", wrong), 422, "CODE_INVALID");
        var right = form("email-verify", Map.of("email", email, "code", code));
        assertThat(post(here, "/auth/email/verify", right).statusCode()).isEqualTo(204);

        var pending = expect(send(here, "GET", "/auth/google/signup", null), 200);
        sameShape(pending, "signup-pending");
        assertThat(pending.required("email").asString()).isEqualTo(email);
        assertThat(pending.required("password_required").asBoolean()).isTrue();

        var signupId = pending.required("signup_id").asString();
        var weak = Map.of("signup_id", signupId, "password", "password1234");
        error(post(here, "/auth/signup", form("email-signup", weak)), 422, "PASSWORD_NOT_ALLOWED");
        var strong = Map.of("signup_id", signupId, "password", PASSWORD);
        String optedIn = form("email-signup-auto-voice", strong);
        var member = expect(post(here, "/auth/signup", optedIn), 201);
        var voice = expect(send(here, "GET", "/voice-profile", null), 200);
        assertThat(voice)
                .isEqualTo(
                        json.readTree(
                                contract("voice/account-profile.response")
                                        .replace("u_a", member.required("user_id").asString())));
        String disable = contract("voice/account-profile.request").replace("u_a", "%s");
        assertThat(send(here, "PUT", "/voice-profile", disable.formatted("other")).statusCode())
                .isEqualTo(403);
        assertThat(
                        send(
                                        here,
                                        "PUT",
                                        "/voice-profile",
                                        disable.formatted(voice.required("user_id").asString()))
                                .statusCode())
                .isEqualTo(204);
        assertThat(
                        expect(send(here, "GET", "/voice-profile", null), 200)
                                .required("auto_voice")
                                .asBoolean())
                .isFalse();
        sameShape(member, "me");
        assertThat(member.required("email").asString()).isEqualTo(email);
        assertThat(member.required("has_password").asBoolean()).isTrue();
        assertThat(expect(send(here, "GET", "/me", null), 200)).isEqualTo(member);
    }

    @Test
    @DisplayName("무엇이 틀렸는지 알리지 않고 거절하며, 5번 틀리면 인증번호로 비밀번호를 새로 정해야 다시 로그인된다")
    void locksUntilPasswordReset() throws Exception {
        var email = address();
        join(here, email);

        var unknown = login(other, address(), PASSWORD);
        error(unknown, 401, "LOGIN_FAILED");
        for (int i = 0; i < 4; i++) {
            var wrong = login(other, email, NEW_PASSWORD);
            assertThat(wrong.statusCode()).isEqualTo(unknown.statusCode());
            assertThat(wrong.body()).isEqualTo(unknown.body());
        }
        error(login(other, email, NEW_PASSWORD), 403, "PASSWORD_RESET_REQUIRED");
        error(login(other, email, PASSWORD), 403, "PASSWORD_RESET_REQUIRED");

        var code = askCode(other, email, "password_reset");
        error(reset(other, email, otherThan(code), NEW_PASSWORD), 422, "CODE_INVALID");
        error(reset(other, email, code, "password1234"), 422, "PASSWORD_NOT_ALLOWED");
        assertThat(reset(other, email, code, NEW_PASSWORD).statusCode()).isEqualTo(204);

        error(login(other, email, PASSWORD), 401, "LOGIN_FAILED");
        var member = expect(login(other, email, NEW_PASSWORD), 200);
        sameShape(member, "me");
        assertThat(expect(send(other, "GET", "/me", null), 200)).isEqualTo(member);
    }

    // 회원은 한 번에 한 기기로만 방에 있을 수 있어 어느 기기로 들어갔는지를 나눠 확인한다.
    @ParameterizedTest(name = "지금 기기로 방에 있음: {0}")
    @ValueSource(booleans = {true, false})
    @DisplayName("설정에서 비밀번호를 바꾸면 지금 기기는 로그인과 방 참여를 유지하고 다른 기기만 로그아웃되고 방에서 나간다")
    void changeKeepsOnlyThisDevice(boolean inRoomHere) throws Exception {
        var userId = twoDevices(address());
        enterRoom(inRoomHere ? here : other);
        assertThat(activeRooms(userId)).isOne();

        var change =
                json.writeValueAsString(
                        Map.of("current_password", PASSWORD, "new_password", NEW_PASSWORD));
        assertThat(send(here, "PUT", "/me/password", change).statusCode()).isEqualTo(204);

        assertThat(send(here, "GET", "/me", null).statusCode()).isEqualTo(200);
        error(send(other, "GET", "/me", null), 401, "LOGIN_REQUIRED");
        assertThat(activeRooms(userId)).isEqualTo(inRoomHere ? 1 : 0);
    }

    @ParameterizedTest(name = "비밀번호를 찾은 기기로 방에 있음: {0}")
    @ValueSource(booleans = {true, false})
    @DisplayName("비밀번호 찾기로 새로 정하면 요청한 기기까지 모든 기기가 로그아웃되고 방에서 나간다")
    void resetEndsEveryDevice(boolean inRoomHere) throws Exception {
        var email = address();
        var userId = twoDevices(email);
        enterRoom(inRoomHere ? here : other);
        assertThat(activeRooms(userId)).isOne();

        var code = askCode(here, email, "password_reset");
        assertThat(reset(here, email, code, NEW_PASSWORD).statusCode()).isEqualTo(204);

        error(send(here, "GET", "/me", null), 401, "LOGIN_REQUIRED");
        error(send(other, "GET", "/me", null), 401, "LOGIN_REQUIRED");
        assertThat(activeRooms(userId)).isZero();
    }

    private static HttpClient browser() {
        return HttpClient.newBuilder()
                .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL))
                .build();
    }

    private static String address() {
        return UUID.randomUUID() + "@example.com";
    }

    private static String otherThan(String code) {
        return code.equals("000000") ? "000001" : "000000";
    }

    /** 가입한 기기와 이메일로 로그인한 다른 기기를 만든다. */
    private String twoDevices(String email) throws Exception {
        var userId = join(here, email);
        expect(login(other, email, PASSWORD), 200);
        return userId;
    }

    private String join(HttpClient browser, String email) throws Exception {
        var code = askCode(browser, email, "signup");
        var verify = form("email-verify", Map.of("email", email, "code", code));
        assertThat(post(browser, "/auth/email/verify", verify).statusCode()).isEqualTo(204);
        var pending = expect(send(browser, "GET", "/auth/google/signup", null), 200);
        var signup =
                Map.of("signup_id", pending.required("signup_id").asString(), "password", PASSWORD);
        return expect(post(browser, "/auth/signup", form("email-signup", signup)), 201)
                .required("user_id")
                .asString();
    }

    private String askCode(HttpClient browser, String email, String purpose) throws Exception {
        var ask = form("email-code", Map.of("email", email, "purpose", purpose));
        expect(post(browser, "/auth/email/code", ask), 202);
        return receivedCode(email);
    }

    private String receivedCode(String email) {
        var code = CODE.matcher(inbox.get(email));
        assertThat(code.find()).isTrue();
        return code.group();
    }

    private HttpResponse<String> login(HttpClient browser, String email, String password)
            throws Exception {
        var login = form("password-login", Map.of("email", email, "password", password));
        return post(browser, "/auth/password/login", login);
    }

    private HttpResponse<String> reset(
            HttpClient browser, String email, String code, String password) throws Exception {
        var reset = Map.of("email", email, "code", code, "new_password", password);
        return post(browser, "/auth/password/reset", form("password-reset", reset));
    }

    /** 다른 사람이 만든 방에 초대로 들어간다. */
    private void enterRoom(HttpClient browser) throws Exception {
        var room = expect(post(host, "/rooms", contract("room/create.request")), 201);
        var link = URI.create(room.required("invite_url").asString()).getPath();
        var join = "/invites/" + link.substring("/i/".length()) + "/join";
        expect(post(browser, join, contract("room/invite-join.request")), 201);
    }

    private int activeRooms(String userId) {
        return db.queryForObject(
                "SELECT count(*) FROM participants WHERE user_id = ? AND left_at IS NULL",
                Integer.class,
                userId);
    }

    private static String contract(String name) throws IOException {
        return Files.readString(Path.of("../contracts/" + name + ".json"));
    }

    /** 웹 테스트가 보낸 요청과 대조하는 예시에서 값만 바꾼다. */
    private String form(String name, Map<String, String> values) throws IOException {
        var form = (ObjectNode) json.readTree(contract("account/" + name + ".request"));
        values.forEach((field, value) -> {
            assertThat(form.has(field)).as(field).isTrue();
            form.put(field, value);
        });
        return form.toString();
    }

    /** 웹 테스트가 서버 응답 대신 쓰는 예시와 필드 이름, 자료형이 같은지 확인한다. */
    private void sameShape(JsonNode actual, String name) throws IOException {
        var example = json.readTree(contract("account/" + name + ".response"));
        assertThat(actual.propertyNames())
                .containsExactlyInAnyOrderElementsOf(example.propertyNames());
        for (var field : example.propertyNames()) {
            assertThat(actual.get(field).getNodeType())
                    .as(field)
                    .isEqualTo(example.get(field).getNodeType());
        }
    }

    private HttpResponse<String> send(HttpClient browser, String method, String path, String body)
            throws Exception {
        var request =
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1" + path))
                        .timeout(Duration.ofSeconds(20));
        if (body == null) {
            request.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            request.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(body));
        }
        return browser.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> post(HttpClient browser, String path, String body)
            throws Exception {
        return send(browser, "POST", path, body);
    }

    private JsonNode expect(HttpResponse<String> response, int status) {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(status);
        return json.readTree(response.body());
    }

    private void error(HttpResponse<String> response, int status, String code) throws IOException {
        assertThat(expect(response, status))
                .isEqualTo(json.readTree(contract("error." + code.toLowerCase(Locale.ROOT))));
    }
}
