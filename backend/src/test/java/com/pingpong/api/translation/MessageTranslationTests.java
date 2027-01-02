package com.pingpong.api.translation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.MemberAccounts;
import com.pingpong.api.translation.MessageTranslationRepository.Line;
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
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.invocation.InvocationOnMock;
import org.mockito.stubbing.Answer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 하루가 쓴 글을 영어로 읽는 여름과 노아가 본다. 바깥은 서버 멤버도 대화 상대도 아니다. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
class MessageTranslationTests {

    private static final String CHANNEL = "c_62";

    @LocalServerPort int port;
    @Autowired JdbcClient db;
    @Autowired TransactionTemplate tx;
    @Autowired StringRedisTemplate redis;
    @Autowired AiQuota quota;
    @Autowired SessionRepository<?> sessions;
    @Autowired JsonMapper json;
    @MockitoBean MessageTranslator translator;
    private final HttpClient http =
            HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();
    private final List<String> logins = new ArrayList<>();
    private final FakeAi ai = new FakeAi();
    private String haru, yeoreum, noah, outsider;

    @BeforeEach
    void setup() {
        tx.executeWithoutResult(status -> {
            db.sql(
                            """
                            INSERT INTO users(user_id,nickname,tag,speak_lang,ai_processing_consent,
                                ai_processing_changed_at,ai_processing_version)
                            SELECT id,name,tag,lang,true,now(),:notice FROM (VALUES
                                ('u_62_haru','하루','0621','ko'),('u_62_yeoreum','여름','0622','en'),
                                ('u_62_noah','노아','0623','en'),('u_62_out','바깥','0624','en')) v(id,name,tag,lang)
                            """)
                    .param("notice", MemberAccounts.NOTICE_VERSION)
                    .update();
            run(
                    "INSERT INTO servers(server_id,name,owner_user_id,game) VALUES ('s_62','번역 서버','u_62_haru','pubg')");
            run(
                    """
                    INSERT INTO server_members(server_id,user_id) VALUES
                        ('s_62','u_62_haru'),('s_62','u_62_yeoreum'),('s_62','u_62_noah')
                    """);
            run(
                    """
                    INSERT INTO channels(channel_id,server_id,name,type) VALUES
                        ('c_62','s_62','일반','text'),('c_62_other','s_62','다른 곳','text'),
                        ('dm_62',null,null,'direct'),('group_62',null,null,'group')
                    """);
            run(
                    """
                    INSERT INTO dm_members(channel_id,user_id) VALUES
                        ('dm_62','u_62_haru'),('dm_62','u_62_yeoreum'),
                        ('group_62','u_62_haru'),('group_62','u_62_yeoreum')
                    """);
            run(
                    "INSERT INTO dm_pairs(channel_id,user_low_id,user_high_id) VALUES ('dm_62','u_62_haru','u_62_yeoreum')");
        });
        haru = login(sessions, "u_62_haru");
        yeoreum = login(sessions, "u_62_yeoreum");
        noah = login(sessions, "u_62_noah");
        outsider = login(sessions, "u_62_out");
        when(translator.translate(any(), any(), any(), any(), any())).thenAnswer(ai);
    }

    @AfterEach
    void cleanup() {
        http.shutdownNow();
        logins.forEach(sessions::deleteById);
        redis.delete(redis.keys("ai_translation_usage:*"));
        tx.executeWithoutResult(status -> {
            run(
                    "DELETE FROM channels WHERE server_id='s_62' OR channel_id IN ('dm_62','group_62')");
            run("DELETE FROM server_members WHERE server_id='s_62'");
            run("DELETE FROM servers WHERE server_id='s_62'");
            run("DELETE FROM users WHERE user_id LIKE 'u_62_%'");
        });
    }

    private <S extends Session> String login(SessionRepository<S> repo, String user) {
        S session = repo.createSession();
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(
                        UsernamePasswordAuthenticationToken.authenticated(
                                user, null, List.of(new SimpleGrantedAuthority("ROLE_USER")))));
        session.setAttribute("id_changed_at", System.currentTimeMillis());
        repo.save(session);
        logins.add(session.getId());
        return Base64.getEncoder().encodeToString(session.getId().getBytes(StandardCharsets.UTF_8));
    }

    private void run(String sql) {
        db.sql(sql).update();
    }

    private CompletableFuture<HttpResponse<String>> request(
            String login, String method, String path, @Nullable Object body) {
        var request =
                HttpRequest.newBuilder(
                                URI.create("http://localhost:" + port + "/api/v1/channels/" + path))
                        .timeout(Duration.ofSeconds(20))
                        .header("Cookie", "SESSION=" + login)
                        .header("Content-Type", "application/json")
                        .method(
                                method,
                                body == null
                                        ? HttpRequest.BodyPublishers.noBody()
                                        : HttpRequest.BodyPublishers.ofString(
                                                json.writeValueAsString(body)))
                        .build();
        return http.sendAsync(request, HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode call(
            String login, String method, String path, @Nullable Object body, int expected) {
        return read(request(login, method, path, body), expected);
    }

    private JsonNode read(CompletableFuture<HttpResponse<String>> response, int expected) {
        var result = response.join();
        assertThat(result.statusCode()).as(result.body()).isEqualTo(expected);
        return json.readTree(result.body().isEmpty() ? "null" : result.body());
    }

    private String write(String login, String channel, String text) {
        var body = Map.of("client_message_id", "once-" + text.hashCode(), "text", text);
        return call(login, "POST", channel + "/messages", body, 201)
                .required("message_id")
                .asString();
    }

    private CompletableFuture<HttpResponse<String>> translating(
            String login, String channel, String lang, String... ids) {
        return request(
                login,
                "POST",
                channel + "/translations",
                Map.of("message_ids", List.of(ids), "lang", lang));
    }

    /** 요청한 순서대로 {@code 상태} 또는 {@code 상태:번역문} */
    private List<String> results(CompletableFuture<HttpResponse<String>> response) {
        return read(response, 200)
                .required("items")
                .valueStream()
                .map(it ->
                        it.required("status").asString()
                                + (it.required("text").isNull()
                                        ? ""
                                        : ":" + it.required("text").asString()))
                .toList();
    }

    private int stored() {
        return db.sql("SELECT count(*) FROM message_translations").query(Integer.class).single();
    }

    private int used(String user) {
        return redis.keys("ai_translation_usage:*:" + user).stream()
                .mapToInt(key -> Integer.parseInt(redis.opsForValue().get(key)))
                .sum();
    }

    /** AI 에 한 번 보낸 것. 글은 모두 본문만 남긴다. */
    private record Sent(
            List<String> texts,
            List<String> before,
            List<String> after,
            Map<String, String> terms,
            @Nullable String game,
            Lang to) {}

    /** 글마다 정한 답을 준다. 정하지 않은 글에는 {@code EN 원문}으로 답한다. */
    private static final class FakeAi implements Answer<Map<String, Optional<String>>> {
        private final List<Sent> sent = new CopyOnWriteArrayList<>();
        private final Map<String, Supplier<Optional<String>>> replies = new ConcurrentHashMap<>();

        @Override
        public Map<String, Optional<String>> answer(InvocationOnMock call) {
            List<Line> burst = call.getArgument(0);
            ChatFlow.Context context = call.getArgument(1);
            sent.add(
                    new Sent(
                            texts(burst),
                            texts(context.before()),
                            texts(context.after()),
                            call.getArgument(2),
                            call.getArgument(3),
                            call.getArgument(4)));
            var answers = new HashMap<String, Optional<String>>();
            for (var line : burst) {
                var reply = replies.get(line.text());
                var text = reply == null ? Optional.of("EN " + line.text()) : reply.get();
                // 쓸 수 없는 답은 빠진다.
                if (text != null) answers.put(line.messageId(), text);
            }
            return answers;
        }

        private static List<String> texts(List<Line> lines) {
            return lines.stream().map(Line::text).toList();
        }

        /** AI 를 부를 때마다 함께 보낸 글 */
        List<List<String>> bursts() {
            return sent.stream().map(Sent::texts).toList();
        }
    }

    /** AI 가 답을 만드는 중인 순간을 붙잡는다. */
    private Slow slow(String text) {
        var slow = new Slow(new CountDownLatch(1), new CountDownLatch(1));
        ai.replies.put(
                text,
                () -> {
                    slow.asked().countDown();
                    try {
                        slow.release().await(20, TimeUnit.SECONDS);
                    } catch (InterruptedException ex) {
                        throw new IllegalStateException(ex);
                    }
                    return Optional.of("LATE " + text);
                });
        return slow;
    }

    private record Slow(CountDownLatch asked, CountDownLatch release) {
        void awaitAsked() throws InterruptedException {
            assertThat(asked.await(5, TimeUnit.SECONDS)).isTrue();
        }
    }

    private static ApiException aiFailed() {
        return new ApiException(ErrorCode.AI_FAILED);
    }

    @Test
    @DisplayName("작성자의 언어와 서버의 게임을 함께 보내고, 만든 번역은 다른 사람이 AI 없이 함께 본다")
    void sharesOneTranslation() {
        var id = write(haru, CHANNEL, "9시에 모여요");

        assertThat(results(translating(yeoreum, CHANNEL, "en", id)))
                .containsExactly("ok:EN 9시에 모여요");
        assertThat(results(translating(noah, CHANNEL, "en", id))).containsExactly("ok:EN 9시에 모여요");

        assertThat(ai.sent)
                .containsExactly(
                        new Sent(
                                List.of("9시에 모여요"),
                                List.of(),
                                List.of(),
                                Map.of(),
                                "pubg",
                                Lang.EN));
        assertThat(used("u_62_yeoreum")).isEqualTo(1);
        assertThat(used("u_62_noah")).isZero();

        results(translating(noah, CHANNEL, "ja", id));
        assertThat(ai.sent).hasSize(2).last().extracting(Sent::to).isEqualTo(Lang.JA);
    }

    @Test
    @DisplayName("여러 사람이 같은 글을 동시에 열어도 AI는 한 번만 부르고 모두 같은 번역을 받는다")
    void translatesOnceForSimultaneousReaders() throws Exception {
        var id = write(haru, CHANNEL, "동시에 열기");
        var slow = slow("동시에 열기");

        var first = translating(yeoreum, CHANNEL, "en", id);
        slow.awaitAsked();
        var others =
                IntStream.range(0, 5).mapToObj(i -> translating(noah, CHANNEL, "en", id)).toList();
        // 늦게 온 요청이 앞 작업을 함께 기다릴 시간을 준다. 못 기다렸다면 AI 를 또 불러 아래 검사가 실패한다.
        Thread.sleep(500);
        slow.release().countDown();

        assertThat(results(first)).containsExactly("ok:LATE 동시에 열기");
        for (var other : others) {
            assertThat(results(other)).containsExactly("ok:LATE 동시에 열기");
        }
        assertThat(ai.sent).hasSize(1);
        assertThat(used("u_62_yeoreum") + used("u_62_noah")).isEqualTo(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"c_62", "dm_62", "group_62"})
    @DisplayName("채널을 볼 수 없는 사람과 대화 참여자가 아닌 사람은 403이고 AI도 부르지 않는다")
    void requiresReadAccess(String channel) {
        var id = write(haru, channel, "우리끼리");

        call(
                outsider,
                "POST",
                channel + "/translations",
                Map.of("message_ids", List.of(id), "lang", "en"),
                403);

        assertThat(ai.sent).isEmpty();
        assertThat(results(translating(yeoreum, channel, "en", id))).containsExactly("ok:EN 우리끼리");
        assertThat(ai.sent)
                .singleElement()
                .extracting(Sent::game)
                .isEqualTo(channel.equals(CHANNEL) ? "pubg" : null);
    }

    @Test
    @DisplayName("번역을 기다리는 사이 서버에서 나가게 된 사람은 번역문도 받지 못한다")
    void checksAccessAgain() throws Exception {
        var id = write(haru, CHANNEL, "나간 뒤");
        var slow = slow("나간 뒤");
        var response = translating(yeoreum, CHANNEL, "en", id);
        slow.awaitAsked();

        run("DELETE FROM server_members WHERE server_id='s_62' AND user_id='u_62_yeoreum'");
        slow.release().countDown();

        assertThat(read(response, 403).toString()).doesNotContain("LATE");
    }

    @Test
    @DisplayName("번역하는 사이 글을 고치면 옛 글의 번역은 저장하지도 보여 주지도 않는다")
    void dropsAnswerForEditedText() throws Exception {
        var id = write(haru, CHANNEL, "9시에 만나");
        var slow = slow("9시에 만나");
        var old = translating(yeoreum, CHANNEL, "en", id);
        slow.awaitAsked();

        call(haru, "PATCH", CHANNEL + "/messages/" + id, Map.of("text", "10시에 만나"), 200);
        slow.release().countDown();

        assertThat(results(old)).containsExactly("failed");
        assertThat(stored()).isZero();
        assertThat(results(translating(noah, CHANNEL, "en", id))).containsExactly("ok:EN 10시에 만나");
    }

    @Test
    @DisplayName("고친 글을 읽은 사람은 옛 글의 번역을 기다리지 않고, 옛 번역은 새 번역을 덮지 못한다")
    void translatesEditedTextRightAway() throws Exception {
        var id = write(haru, CHANNEL, "9시에 만나");
        var slow = slow("9시에 만나");
        var old = translating(yeoreum, CHANNEL, "en", id);
        slow.awaitAsked();

        call(haru, "PATCH", CHANNEL + "/messages/" + id, Map.of("text", "10시에 만나"), 200);
        assertThat(results(translating(noah, CHANNEL, "en", id))).containsExactly("ok:EN 10시에 만나");
        slow.release().countDown();

        assertThat(results(old)).containsExactly("ok:EN 10시에 만나");
        assertThat(results(translating(noah, CHANNEL, "en", id))).containsExactly("ok:EN 10시에 만나");
    }

    @Test
    @DisplayName("번역한 글을 고치면 저장한 번역이 바로 사라지고 새 글로 다시 만든다")
    void forgetsTranslationOnEdit() {
        var id = write(haru, CHANNEL, "9시");
        results(translating(yeoreum, CHANNEL, "en", id));
        results(translating(yeoreum, CHANNEL, "ja", id));
        assertThat(stored()).isEqualTo(2);

        call(haru, "PATCH", CHANNEL + "/messages/" + id, Map.of("text", "10시"), 200);

        assertThat(stored()).isZero();
        assertThat(results(translating(yeoreum, CHANNEL, "en", id))).containsExactly("ok:EN 10시");
    }

    @Test
    @DisplayName("지운 글은 번역도 바로 지우고, 30일 보관본에는 원문만 남으며, 늦게 온 번역도 저장하지 않는다")
    void forgetsTranslationOnDelete() throws Exception {
        var id = write(haru, CHANNEL, "지울 글");
        results(translating(yeoreum, CHANNEL, "en", id));
        var slow = slow("지울 글");
        var late = translating(noah, CHANNEL, "ja", id);
        slow.awaitAsked();

        call(haru, "DELETE", CHANNEL + "/messages/" + id, null, 204);
        slow.release().countDown();

        assertThat(results(late)).containsExactly("skipped");
        assertThat(results(translating(yeoreum, CHANNEL, "en", id))).containsExactly("skipped");
        assertThat(stored()).isZero();
        assertThat(
                        db.sql("SELECT body FROM deleted_message_contents WHERE message_id=?")
                                .param(id)
                                .query(String.class)
                                .single())
                .isEqualTo("지울 글");
    }

    @Test
    @DisplayName("한 글만 실패해도 나머지는 요청한 순서대로 주고, 다시 요청하면 실패한 글만 새로 만든다")
    void retriesOnlyFailedMessage() {
        var good = write(haru, CHANNEL, "되는 글");
        var bad = write(noah, CHANNEL, "안 되는 글");
        ai.replies.put(
                "안 되는 글",
                () -> {
                    throw aiFailed();
                });

        assertThat(results(translating(yeoreum, CHANNEL, "en", bad, good)))
                .containsExactly("failed", "ok:EN 되는 글");
        ai.replies.clear();
        assertThat(results(translating(yeoreum, CHANNEL, "en", bad, good)))
                .containsExactly("ok:EN 안 되는 글", "ok:EN 되는 글");

        assertThat(ai.bursts())
                .containsExactlyInAnyOrder(List.of("되는 글"), List.of("안 되는 글"), List.of("안 되는 글"));
    }

    @Test
    @DisplayName("AI가 끝내 답하지 않으면 웹이 포기하기 전에 실패로 답하고, 뒤늦은 번역은 다음 요청이 쓴다")
    void answersBeforeBrowserGivesUp() throws Exception {
        var id = write(haru, CHANNEL, "느린 글");
        var slow = slow("느린 글");
        long started = System.nanoTime();

        assertThat(results(translating(yeoreum, CHANNEL, "en", id))).containsExactly("failed");

        assertThat(Duration.ofNanos(System.nanoTime() - started))
                .isLessThan(Duration.ofSeconds(10));
        var retry = translating(yeoreum, CHANNEL, "en", id);
        slow.release().countDown();
        assertThat(results(retry)).containsExactly("ok:LATE 느린 글");
        assertThat(ai.sent).hasSize(1);
    }

    @Test
    @DisplayName("이미 읽는 사람의 언어로 쓴 글은 번역 없이 기억해 두고 다시 묻지 않는다")
    void remembersSameLanguage() {
        var id = write(haru, CHANNEL, "gg");
        ai.replies.put("gg", Optional::empty);

        assertThat(results(translating(yeoreum, CHANNEL, "en", id))).containsExactly("skipped");
        assertThat(results(translating(noah, CHANNEL, "en", id))).containsExactly("skipped");

        assertThat(ai.sent).hasSize(1);
    }

    @Test
    @DisplayName("동의하지 않았거나 예전 안내에 동의한 작성자의 글은 보내지 않고, 동의를 끄면 만들어 둔 번역도 숨긴다")
    void requiresAuthorConsent() {
        var id = write(haru, CHANNEL, "동의한 글");
        assertThat(results(translating(yeoreum, CHANNEL, "en", id))).containsExactly("ok:EN 동의한 글");

        for (var change :
                List.of(
                        "ai_processing_consent=false",
                        "ai_processing_consent=true, ai_processing_version='account-old'",
                        "ai_processing_consent=NULL, ai_processing_version=NULL")) {
            run("UPDATE users SET " + change + " WHERE user_id='u_62_haru'");
            assertThat(results(translating(yeoreum, CHANNEL, "en", id)))
                    .as(change)
                    .containsExactly("skipped");
            assertThat(results(translating(yeoreum, CHANNEL, "ja", id)))
                    .as(change)
                    .containsExactly("skipped");
        }
        assertThat(ai.sent).hasSize(1);
    }

    @Test
    @DisplayName("번역을 기다리는 사이 작성자가 동의를 끄면 만든 번역을 버린다")
    void dropsAnswerAfterWithdrawal() throws Exception {
        var id = write(haru, CHANNEL, "동의 철회");
        var slow = slow("동의 철회");
        var response = translating(yeoreum, CHANNEL, "en", id);
        slow.awaitAsked();

        run("UPDATE users SET ai_processing_consent=false WHERE user_id='u_62_haru'");
        slow.release().countDown();

        assertThat(results(response)).containsExactly("skipped");
        assertThat(stored()).isZero();
    }

    @Test
    @DisplayName("오늘 횟수를 다 쓰면 새 번역만 멈추고, 이미 만든 번역은 계속 보인다")
    void stopsAtDailyLimit() {
        var made = write(haru, CHANNEL, "만든 글");
        var fresh = write(haru, CHANNEL, "새 글");
        results(translating(noah, CHANNEL, "en", made));
        for (int i = 0; i < AiQuota.DAILY_TRANSLATIONS; i++) quota.useTranslation("u_62_yeoreum");

        assertThat(results(translating(yeoreum, CHANNEL, "en", made, fresh)))
                .containsExactly("ok:EN 만든 글", "limited");

        assertThat(ai.sent).hasSize(1);
        // 한도를 다 쓴 사람이 먼저 열어도 횟수가 남은 사람은 번역을 받는다.
        assertThat(results(translating(noah, CHANNEL, "en", fresh))).containsExactly("ok:EN 새 글");
    }

    @Test
    @DisplayName("한 사람이 이어 쓴 글은 AI를 한 번만 불러 글마다 저장하고, 횟수도 한 번으로 센다")
    void translatesBurstInOneCall() {
        var first = write(haru, CHANNEL, "나 지금");
        var second = write(haru, CHANNEL, "가는 중");
        var reply = write(noah, CHANNEL, "ok");

        assertThat(results(translating(yeoreum, CHANNEL, "ja", reply, second, first)))
                .containsExactly("ok:EN ok", "ok:EN 가는 중", "ok:EN 나 지금");

        assertThat(ai.bursts()).containsExactlyInAnyOrder(List.of("나 지금", "가는 중"), List.of("ok"));
        assertThat(used("u_62_yeoreum")).isEqualTo(2);
        assertThat(stored()).isEqualTo(3);

        // 글마다 저장하므로 하나를 고쳐도 나머지 번역은 남는다.
        call(haru, "PATCH", CHANNEL + "/messages/" + second, Map.of("text", "도착"), 200);
        assertThat(results(translating(noah, CHANNEL, "ja", first, second)))
                .containsExactly("ok:EN 나 지금", "ok:EN 도착");
        assertThat(ai.sent).hasSize(3).last().extracting(Sent::texts).isEqualTo(List.of("도착"));
    }

    @Test
    @DisplayName("묶어 물은 답을 쓸 수 없는 글만 하나씩 다시 묻고, 부를 때마다 센다")
    void asksAgainOneByOne() {
        var ids = List.of("하나", "둘", "셋").stream().map(it -> write(haru, CHANNEL, it)).toList();
        var asked = new AtomicInteger();
        ai.replies.put("둘", () -> asked.getAndIncrement() == 0 ? null : Optional.of("two"));
        ai.replies.put("셋", () -> null);

        assertThat(results(translating(yeoreum, CHANNEL, "en", ids.toArray(String[]::new))))
                .containsExactly("ok:EN 하나", "ok:two", "failed");

        assertThat(ai.bursts())
                .containsExactly(List.of("하나", "둘", "셋"), List.of("둘"), List.of("셋"));
        assertThat(ai.sent.get(1))
                .extracting(Sent::before, Sent::after)
                .containsExactly(List.of("하나"), List.of("셋"));
        assertThat(used("u_62_yeoreum")).isEqualTo(3);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "UPDATE users SET ai_processing_consent=false WHERE user_id='u_62_haru'",
                "UPDATE messages SET body=NULL, deleted_at=now() WHERE author_id='u_62_haru'",
                "DELETE FROM server_members WHERE server_id='s_62' AND user_id='u_62_yeoreum'"
            })
    @DisplayName("묶어 물은 답을 기다리는 사이 동의를 끄거나, 글을 지우거나, 읽는 사람이 나가면 하나씩 다시 보내지 않는다")
    void checksAgainBeforeEveryCall(String change) {
        var first = write(haru, CHANNEL, "하나");
        var second = write(haru, CHANNEL, "둘");
        ai.replies.put("하나", () -> null);
        ai.replies.put(
                "둘",
                () -> {
                    run(change);
                    return null;
                });

        translating(yeoreum, CHANNEL, "en", first, second).join();

        assertThat(ai.sent).hasSize(1);
        assertThat(stored()).isZero();
    }

    @Test
    @DisplayName("하나씩 다시 물을 때 한 글에서 AI가 실패해도 나머지 글은 번역한다")
    void keepsGoingAfterOneFailure() {
        var ids = List.of("하나", "둘").stream().map(it -> write(haru, CHANNEL, it)).toList();
        var asked = new AtomicInteger();
        ai.replies.put(
                "하나",
                () -> {
                    if (asked.getAndIncrement() == 0) return null;
                    throw aiFailed();
                });
        var others = new AtomicInteger();
        ai.replies.put("둘", () -> others.getAndIncrement() == 0 ? null : Optional.of("two"));

        assertThat(results(translating(yeoreum, CHANNEL, "en", ids.toArray(String[]::new))))
                .containsExactly("failed", "ok:two");
    }

    @Test
    @DisplayName("하나씩 다시 묻다가 횟수를 다 쓰면 묻지 못한 글만 한도로 답한다")
    void limitsOnlyUnaskedLines() {
        var ids = List.of("하나", "둘", "셋").stream().map(it -> write(haru, CHANNEL, it)).toList();
        for (var text : List.of("하나", "둘", "셋")) ai.replies.put(text, () -> null);
        for (int i = 2; i < AiQuota.DAILY_TRANSLATIONS; i++) quota.useTranslation("u_62_yeoreum");

        assertThat(results(translating(yeoreum, CHANNEL, "en", ids.toArray(String[]::new))))
                .containsExactly("failed", "limited", "limited");

        assertThat(ai.sent).hasSize(2);
    }

    @Test
    @DisplayName("횟수를 다 쓴 사람의 요청을 함께 기다린 사람은 자기 횟수로 번역을 받는다")
    void translatesWithOwnQuotaAfterWaiting() {
        var id = write(haru, CHANNEL, "먼저 연 사람은 한도");
        for (int i = 0; i < AiQuota.DAILY_TRANSLATIONS; i++) quota.useTranslation("u_62_yeoreum");

        // 용어집을 잠가 앞 작업을 횟수를 세기 직전에 세워 둔다.
        var responses =
                tx.execute(status -> {
                    run("LOCK TABLE glossary_sets IN ACCESS EXCLUSIVE MODE");
                    var first = translating(yeoreum, CHANNEL, "en", id);
                    pause();
                    var second = translating(noah, CHANNEL, "en", id);
                    pause();
                    return List.of(first, second);
                });

        assertThat(results(responses.get(0))).containsExactly("limited");
        assertThat(results(responses.get(1))).containsExactly("ok:EN 먼저 연 사람은 한도");
        assertThat(ai.sent).hasSize(1);
        assertThat(used("u_62_noah")).isEqualTo(1);
    }

    private static void pause() {
        try {
            Thread.sleep(500);
        } catch (InterruptedException ex) {
            throw new IllegalStateException(ex);
        }
    }

    @Test
    @DisplayName("내가 쓴 글은 직접 요청해도 번역하지 않고, 다른 글의 참고로만 쓴다")
    void skipsOwnMessages() {
        var mine = write(yeoreum, CHANNEL, "내가 쓴 글");
        var other = write(haru, CHANNEL, "남이 쓴 글");

        assertThat(results(translating(yeoreum, CHANNEL, "en", mine, other)))
                .containsExactly("skipped", "ok:EN 남이 쓴 글");

        assertThat(ai.sent)
                .singleElement()
                .extracting(Sent::texts, Sent::before)
                .containsExactly(List.of("남이 쓴 글"), List.of("내가 쓴 글"));
    }

    @Test
    @DisplayName("번역한 뒤에 한 줄을 더 쓰면 그 줄만 번역하고, 앞의 줄은 참고로 보내며, 보이던 번역은 그대로다")
    void translatesOnlyAddedLine() {
        var first = write(haru, CHANNEL, "내일");
        results(translating(yeoreum, CHANNEL, "en", first));
        var added = write(haru, CHANNEL, "9시 어때");
        ai.replies.put("내일", () -> Optional.of("CHANGED"));

        assertThat(results(translating(yeoreum, CHANNEL, "en", first, added)))
                .containsExactly("ok:EN 내일", "ok:EN 9시 어때");

        assertThat(ai.sent)
                .last()
                .extracting(Sent::texts, Sent::before)
                .containsExactly(List.of("9시 어때"), List.of("내일"));
    }

    @Test
    @DisplayName("묶음의 글 하나를 번역 중에 고치면 그 글의 번역만 버린다")
    void dropsOnlyEditedLineOfBurst() throws Exception {
        var first = write(haru, CHANNEL, "9시에");
        var second = write(haru, CHANNEL, "만나");
        var slow = slow("만나");
        var response = translating(yeoreum, CHANNEL, "en", first, second);
        slow.awaitAsked();

        // 번역을 기다리는 동안에도 수정은 기다리지 않는다.
        long started = System.nanoTime();
        call(haru, "PATCH", CHANNEL + "/messages/" + first, Map.of("text", "10시에"), 200);
        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(3));
        slow.release().countDown();

        assertThat(results(response)).containsExactly("failed", "ok:LATE 만나");
    }

    @Test
    @DisplayName("앞뒤 글 중에서 지운 글, 일반 글이 아닌 글, 동의하지 않은 사람의 글은 참고로도 보내지 않는다")
    void sendsOnlyAllowedContext() {
        write(noah, CHANNEL, "who is coming");
        write(yeoreum, CHANNEL, "secret of a member without consent");
        var deleted = write(noah, CHANNEL, "deleted words");
        call(noah, "DELETE", CHANNEL + "/messages/" + deleted, null, 204);
        var welcome = write(noah, CHANNEL, "welcome text");
        db.sql("UPDATE messages SET message_type='MEMBER_JOINED' WHERE message_id=?")
                .param(welcome)
                .update();
        write(haru, "c_62_other", "다른 채널 글");
        var target = write(haru, CHANNEL, "나 갈게");
        write(noah, CHANNEL, "nice");
        run("UPDATE users SET ai_processing_version='account-old' WHERE user_id='u_62_yeoreum'");

        results(translating(yeoreum, CHANNEL, "en", target));

        assertThat(ai.sent)
                .singleElement()
                .extracting(Sent::texts, Sent::before, Sent::after)
                .containsExactly(List.of("나 갈게"), List.of("who is coming"), List.of("nice"));
    }

    @Test
    @DisplayName("참고한 앞 글을 나중에 고쳐도 이미 만든 번역은 다시 만들지 않는다")
    void keepsTranslationWhenContextChanges() {
        var before = write(noah, CHANNEL, "9?");
        var target = write(haru, CHANNEL, "그때 봐");
        results(translating(yeoreum, CHANNEL, "en", target));

        call(noah, "PATCH", CHANNEL + "/messages/" + before, Map.of("text", "10?"), 200);

        assertThat(results(translating(yeoreum, CHANNEL, "en", target)))
                .containsExactly("ok:EN 그때 봐");
        assertThat(ai.sent).hasSize(1);
    }

    @Test
    @DisplayName("글에 나온 서버 용어와 게임 기본 용어만 함께 보내고, DM에는 용어를 보내지 않는다")
    void sendsTermsInText() {
        run(
                """
                INSERT INTO glossary_sets(glossary_set_id,name,server_id) VALUES ('gs_62','우리 말','s_62')
                """);
        run(
                """
                INSERT INTO glossary_set_terms
                    (glossary_set_id,game,source_text,source_lang,translations,alias_nickname) VALUES
                    ('gs_62',null,'민초단 집합','ko','{"en":"mint squad up"}',null),
                    ('gs_62',null,'안 나온 말','ko','{"en":"unused"}',null),
                    ('gs_62',null,'대장','ko','{"en":"하루"}','하루'),
                    ('gs_62',null,'012345','ko','{"en":"our room"}',null)
                """);

        results(translating(yeoreum, CHANNEL, "en", write(haru, CHANNEL, "대장 민초단집합 포친키에서 012345")));
        results(translating(yeoreum, "dm_62", "en", write(haru, "dm_62", "포친키 가자")));

        assertThat(ai.sent)
                .extracting(Sent::terms)
                .containsExactly(Map.of("민초단 집합", "mint squad up", "포친키", "Pochinki"), Map.of());
    }

    @Test
    @DisplayName("안내가 바뀐 뒤 다시 동의하면 그때부터 그 사람의 글을 번역한다")
    void translatesAfterAgreeingAgain() {
        run("UPDATE users SET ai_processing_version='account-v6' WHERE user_id='u_62_haru'");
        var id = write(haru, CHANNEL, "다시 동의");
        assertThat(results(translating(yeoreum, CHANNEL, "en", id))).containsExactly("skipped");

        db.sql("UPDATE users SET ai_processing_version=? WHERE user_id='u_62_haru'")
                .param(MemberAccounts.NOTICE_VERSION)
                .update();

        assertThat(results(translating(yeoreum, CHANNEL, "en", id))).containsExactly("ok:EN 다시 동의");
    }

    @Test
    @DisplayName("다른 채널의 글, 환영 글, 없는 글은 본문을 보내지 않고 건너뛴다")
    void skipsOtherMessages() {
        var elsewhere = write(haru, "c_62_other", "다른 채널 글");
        var welcome = write(haru, CHANNEL, "환영해요");
        db.sql("UPDATE messages SET message_type='MEMBER_JOINED' WHERE message_id=?")
                .param(welcome)
                .update();

        assertThat(results(translating(yeoreum, CHANNEL, "en", elsewhere, welcome, "m_none")))
                .containsExactly("skipped", "skipped", "skipped");
        assertThat(ai.sent).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"message_ids\":[],\"lang\":\"en\"}",
                "{\"message_ids\":[null],\"lang\":\"en\"}",
                "{\"message_ids\":[\"m_1\\u0000\"],\"lang\":\"en\"}",
                "{\"message_ids\":[\"m_1\"]}",
                "{\"message_ids\":[\"m_1\"],\"lang\":\"fr\"}"
            })
    @DisplayName("빈 목록, 잘못된 ID, 지원하지 않는 언어는 422로 거절한다")
    void rejectsInvalidRequest(String body) {
        call(yeoreum, "POST", CHANNEL + "/translations", json.readTree(body), 422);
    }

    @Test
    @DisplayName("한 번에 20개까지만 받는다")
    void limitsBatch() {
        var ids = IntStream.rangeClosed(1, 21).mapToObj(i -> "m_" + i).toList();

        call(
                yeoreum,
                "POST",
                CHANNEL + "/translations",
                Map.of("message_ids", ids, "lang", "en"),
                422);
        call(
                yeoreum,
                "POST",
                CHANNEL + "/translations",
                Map.of("message_ids", ids.subList(0, 20), "lang", "en"),
                200);
    }

    @Test
    @DisplayName("웹과 함께 쓰는 요청·응답 예시를 그대로 읽고 만든다")
    void matchesContract() throws Exception {
        var example = Path.of("../contracts/chat");
        var request = json.readTree(Files.readString(example.resolve("translations.request.json")));
        var response =
                json.readTree(Files.readString(example.resolve("translations.response.json")));
        var original = List.of("9시에 모여요 <@u_2>", "실패할 글", "번역하지 않을 글", "한도를 넘긴 글");
        for (int i = 0; i < original.size(); i++) {
            db.sql("UPDATE messages SET message_id=:id WHERE message_id=:old")
                    .param("id", "m_" + (i + 1))
                    .param("old", write(i == 3 ? noah : haru, CHANNEL, original.get(i)))
                    .update();
        }
        ai.replies.put(original.get(0), () -> Optional.of("Let's meet at 9 <@u_2>"));
        ai.replies.put(original.get(1), () -> null);
        ai.replies.put(original.get(2), Optional::empty);
        var expected = response.required("items");
        var firstThree = json.createObjectNode();
        firstThree.set("lang", request.required("lang"));
        firstThree.putPOJO("message_ids", List.of("m_1", "m_2", "m_3"));

        var items =
                call(yeoreum, "POST", CHANNEL + "/translations", firstThree, 200).required("items");
        for (int i = 0; i < 3; i++) assertThat(items.get(i)).isEqualTo(expected.get(i));
        // 이제 새 번역을 만들 횟수가 없다.
        for (int i = 0; i < AiQuota.DAILY_TRANSLATIONS; i++) quota.useTranslation("u_62_yeoreum");
        assertThat(
                        call(yeoreum, "POST", CHANNEL + "/translations", request, 200)
                                .required("items")
                                .get(3))
                .isEqualTo(expected.get(3));
        assertThat(
                        response.required("items")
                                .valueStream()
                                .map(it -> it.required("status").asString())
                                .collect(Collectors.toSet()))
                .hasSameSizeAs(TranslationStatus.values());
    }
}
