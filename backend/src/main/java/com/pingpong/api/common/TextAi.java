package com.pingpong.api.common;

import com.openai.client.OpenAIClient;
import com.openai.client.okhttp.OpenAIOkHttpClient;
import com.openai.core.RequestOptions;
import com.openai.errors.OpenAIException;
import com.openai.models.Reasoning;
import com.openai.models.ReasoningEffort;
import com.openai.models.responses.ResponseCreateParams;
import com.openai.models.responses.ResponseStatus;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * 글을 다루는 AI 를 부르는 한 곳. OpenAI 를 부르며, 실패는 모두 {@code AI_FAILED} 로 알린다.
 *
 * <p>사용자의 요청으로 부를 때는 먼저 {@link AiQuota} 로 센다.
 */
@Component
public class TextAi {

    private static final Logger log = LoggerFactory.getLogger(TextAi.class);

    /** 사용자가 화면에서 기다린다. 오래 걸리면 포기하고 직접 입력하게 한다. */
    private static final Duration TIMEOUT = Duration.ofSeconds(8);

    private final String model;
    private final @Nullable OpenAIClient client;
    private final JsonMapper json;

    @Autowired
    TextAi(
            @Value("${TEXT_AI_MODEL:}") String model,
            @Value("${OPENAI_API_KEY:}") String apiKey,
            JsonMapper json) {
        this(
                model,
                model.isBlank() || apiKey.isBlank() ? null : client(apiKey, null, TIMEOUT),
                json);
    }

    TextAi(String model, @Nullable OpenAIClient client, JsonMapper json) {
        this.model = model;
        this.client = client;
        this.json = json;
    }

    static OpenAIClient client(String apiKey, @Nullable String baseUrl, Duration timeout) {
        var builder = OpenAIOkHttpClient.builder().apiKey(apiKey).timeout(timeout).maxRetries(0);
        return baseUrl == null ? builder.build() : builder.baseUrl(baseUrl).build();
    }

    /**
     * 지시와 자료를 보내고 {@code format} 모양으로 받는다. 모델이나 키를 정하지 않은 환경에서는 부르지 않고 바로 실패로 알린다.
     *
     * @param format 모델이 채울 레코드. 없을 수 있는 값은 {@code Optional} 로 둔다. enum 은 상수 이름 그대로 오가므로
     *     {@code @JsonProperty} 를 붙인 enum 은 쓰지 않는다.
     * @param data 사용자가 쓴 글. 지시문처럼 읽히지 않게 JSON 값으로 보낸다.
     */
    public <T> T ask(Class<T> format, String instructions, Map<String, String> data) {
        return ask(format, instructions, data, RequestOptions.none());
    }

    /** 부르는 쪽이 더 짧게 기다려야 할 때 시간을 정해 부른다. */
    public <T> T ask(
            Class<T> format, String instructions, Map<String, String> data, Duration timeout) {
        return ask(format, instructions, data, RequestOptions.builder().timeout(timeout).build());
    }

    private <T> T ask(
            Class<T> format,
            String instructions,
            Map<String, String> data,
            RequestOptions options) {
        if (client == null) {
            throw new ApiException(ErrorCode.AI_FAILED);
        }
        try {
            var params =
                    ResponseCreateParams.builder()
                            .model(model)
                            .maxOutputTokens(2000)
                            // 기본값은 요청과 응답을 OpenAI 에 저장한다.
                            .store(false)
                            // 정하지 않으면 모델마다 생각하는 정도가 달라 기다리는 시간이 바뀐다. 짧은 글이라 낮게 둔다.
                            .reasoning(Reasoning.builder().effort(ReasoningEffort.LOW).build())
                            .instructions(instructions)
                            .input(json.writeValueAsString(data))
                            .text(format)
                            .build();
            var response = client.responses().create(params, options);
            // 길이 제한에 걸린 응답은 형식이 맞아 보여도 쓰지 않는다. 거절한 응답에는 outputText 가 없다.
            if (response.status().filter(ResponseStatus.COMPLETED::equals).isEmpty()) {
                throw new ApiException(ErrorCode.AI_FAILED);
            }
            return response.output().stream()
                    .flatMap(List::stream)
                    .flatMap(item -> item.message().stream())
                    .flatMap(message -> message.content().stream())
                    .flatMap(List::stream)
                    .flatMap(content -> content.outputText().stream())
                    .findFirst()
                    .orElseThrow(() -> new ApiException(ErrorCode.AI_FAILED));
        } catch (OpenAIException ex) {
            // 예외 메시지에 사용자가 쓴 글이나 모델 응답이 들어 있을 수 있어 종류만 남긴다.
            log.warn("글 AI 호출 실패 type={}", ex.getClass().getSimpleName());
            throw new ApiException(ErrorCode.AI_FAILED);
        }
    }
}
