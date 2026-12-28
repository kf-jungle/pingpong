package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import com.anthropic.bedrock.backends.BedrockBackend;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.regions.Region;
import tools.jackson.databind.json.JsonMapper;

class TermTranslatorTests {

    private static final String MODEL = "test-model";

    private final JsonMapper json = JsonMapper.builder().build();
    private final AtomicReference<String> path = new AtomicReference<>();
    private final AtomicReference<String> body = new AtomicReference<>();
    private final CountDownLatch finished = new CountDownLatch(1);
    private HttpServer bedrock;
    private int status = 200;
    private String response;
    private boolean silent;

    @BeforeEach
    void startFakeBedrock() throws Exception {
        bedrock = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        bedrock.createContext(
                "/",
                exchange -> {
                    path.set(exchange.getRequestURI().getPath());
                    body.set(
                            new String(
                                    exchange.getRequestBody().readAllBytes(),
                                    StandardCharsets.UTF_8));
                    if (silent) {
                        try {
                            finished.await();
                        } catch (InterruptedException ex) {
                            Thread.currentThread().interrupt();
                        }
                    }
                    var bytes = response.getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().add("Content-Type", "application/json");
                    exchange.sendResponseHeaders(status, bytes.length);
                    exchange.getResponseBody().write(bytes);
                    exchange.close();
                });
        bedrock.start();
        response = answer("end_turn", "finish the knock");
    }

    @AfterEach
    void stopFakeBedrock() {
        finished.countDown();
        bedrock.stop(0);
    }

    private String answer(String stopReason, String expression) {
        var message = json.createObjectNode();
        message.put("id", "msg_1").put("type", "message").put("role", "assistant");
        message.put("model", MODEL).put("stop_reason", stopReason).putNull("stop_sequence");
        message.putArray("content")
                .addObject()
                .put("type", "text")
                .put(
                        "text",
                        json.writeValueAsString(
                                json.createObjectNode().put("expression", expression)));
        message.putObject("usage").put("input_tokens", 1).put("output_tokens", 1);
        return json.writeValueAsString(message);
    }

    private String translate() {
        var backend =
                BedrockBackend.builder()
                        .awsCredentials(AwsBasicCredentials.create("test", "test"))
                        .region(Region.AP_NORTHEAST_2)
                        .baseUrl("http://127.0.0.1:" + bedrock.getAddress().getPort())
                        .build();
        var client = TermTranslator.client(backend, Duration.ofSeconds(silent ? 1 : 5));
        try {
            return new TermTranslator(MODEL, client, json)
                    .translate("확킬", Lang.KO, "기절한 적을 \"마무리\"", Lang.EN, "pubg");
        } finally {
            client.close();
        }
    }

    private void assertAiFailed() {
        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(this::translate)
                .satisfies(ex -> assertThat(ex.errorCode()).isEqualTo(ErrorCode.AI_FAILED));
    }

    @Test
    @DisplayName("용어와 뜻을 자료로 보내고 모델이 만든 표현을 돌려준다")
    void returnsExpression() {
        assertThat(translate()).isEqualTo("finish the knock");

        assertThat(path.get()).isEqualTo("/model/" + MODEL + "/invoke");
        var sent = json.readTree(body.get());
        // 이 모델들은 temperature 를 받지 않는다.
        assertThat(sent.has("temperature")).isFalse();
        assertThat(sent.at("/output_config/effort").stringValue()).isEqualTo("low");
        assertThat(sent.at("/output_config/format/type").stringValue()).isEqualTo("json_schema");
        assertThat(sent.required("system").toString()).contains("Korean", "English");
        var content = sent.at("/messages/0/content");
        var data =
                json.readTree(
                        content.isString()
                                ? content.stringValue()
                                : content.at("/0/text").stringValue());
        assertThat(data.required("term").stringValue()).isEqualTo("확킬");
        assertThat(data.required("meaning").stringValue()).isEqualTo("기절한 적을 \"마무리\"");
        assertThat(data.required("game").stringValue()).isEqualTo("pubg");
    }

    @ParameterizedTest
    @CsvSource({"refusal, finish", "max_tokens, finish", "end_turn, ' '", "end_turn, 'one\ntwo'"})
    @DisplayName("거절했거나 끊겼거나 한 줄이 아닌 응답은 쓰지 않는다")
    void rejectsUnusableAnswer(String stopReason, String expression) {
        response = answer(stopReason, expression);

        assertAiFailed();
    }

    @Test
    @DisplayName("저장할 수 없을 만큼 긴 표현은 쓰지 않는다")
    void rejectsLongExpression() {
        response = answer("end_turn", "a".repeat(101));

        assertAiFailed();
    }

    @ParameterizedTest
    @ValueSource(ints = {403, 429, 500})
    @DisplayName("권한이 없거나 서버가 실패하면 AI_FAILED 로 알린다")
    void reportsServerFailure(int failure) {
        status = failure;
        response = "{\"message\": \"failed\"}";

        assertAiFailed();
    }

    @ParameterizedTest
    @ValueSource(strings = {"not json", "[]", "{}"})
    @DisplayName("형식이 다른 응답은 AI_FAILED 로 알린다")
    void rejectsMalformedAnswer(String text) {
        response =
                answer("end_turn", "x")
                        .replace(
                                json.writeValueAsString("{\"expression\":\"x\"}"),
                                json.writeValueAsString(text));

        assertAiFailed();
    }

    @Test
    @DisplayName("모델이 답하지 않으면 정한 시간 뒤에 포기한다")
    void givesUpWhenModelIsSilent() {
        silent = true;

        assertAiFailed();
    }

    @Test
    @DisplayName("모델을 정하지 않은 환경에서는 부르지 않고 AI_FAILED 로 알린다")
    void failsWithoutModel() {
        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(() ->
                        new TermTranslator("", json)
                                .translate("확킬", Lang.KO, "마무리", Lang.EN, "pubg"))
                .satisfies(ex -> assertThat(ex.errorCode()).isEqualTo(ErrorCode.AI_FAILED));
        assertThat(path.get()).isNull();
    }

    @Test
    @DisplayName("AWS 권한이 없어도 서버는 켜지고 미리보기만 실패한다")
    void startsWithoutAwsCredentials() {
        var translator =
                new TermTranslator(
                        MODEL,
                        TermTranslator.client(
                                BedrockBackend.builder()
                                        .awsCredentialsProvider(() -> {
                                            throw SdkClientException.create("권한 없음");
                                        })
                                        .region(Region.AP_NORTHEAST_2)
                                        .build(),
                                Duration.ofSeconds(1)),
                        json);

        assertThatExceptionOfType(ApiException.class)
                .isThrownBy(() -> translator.translate("확킬", Lang.KO, "마무리", Lang.EN, "pubg"))
                .satisfies(ex -> assertThat(ex.errorCode()).isEqualTo(ErrorCode.AI_FAILED));
    }
}
