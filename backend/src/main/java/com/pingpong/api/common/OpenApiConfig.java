package com.pingpong.api.common;

import io.swagger.v3.core.jackson.ModelResolver;
import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeIn;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.JsonSchema;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.responses.ApiResponse;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springdoc.core.customizers.GlobalOperationCustomizer;
import org.springdoc.core.customizers.JavaNullablePropertyCustomizer;
import org.springdoc.core.properties.SpringDocConfigProperties;
import org.springdoc.core.providers.ObjectMapperProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** springdoc 을 끄면 아래 빈에 필요한 springdoc 빈도 없어 서버가 뜨지 않으므로, 켜져 있을 때만 쓴다. */
@Configuration
@ConditionalOnProperty(
        name = "springdoc.api-docs.enabled",
        havingValue = "true",
        matchIfMissing = true)
@OpenAPIDefinition(
        info =
                @Info(
                        title = "PingPong API",
                        version = "0.10",
                        description =
                                """
                                - **상태:** 팀 검토 전 초안. 기준은 저장소의 `docs/api/`다.
                                - **우선순위:** 제목에 `[P1]`, `[P2]`가 없으면 P0다. P1과 P2는 설계 후보라 대부분 경로만 있고 필드는 미정이다.
                                - **필드 설명 끝의 표시:** `(제안)`은 명세서에 없어 초안에서 추가한 필드, `(검토 중)`은 명세서에 제안으로 적힌 필드다. 필드 타입, 필수 여부, API별 상태 코드도 모두 제안이다.
                                - **실패 응답:** 모두 `code`와 `message`를 담는다. 화면은 `code`로 분기한다. API마다 특별히 처리할 오류만 적었고, 나머지는 `default`의 공통 오류를 따른다.
                                - **실행(Try it out):** 아직 구현하지 않은 API는 501이 나온다.\
                                """))
@SecurityScheme(
        name = "session",
        type = SecuritySchemeType.APIKEY,
        in = SecuritySchemeIn.COOKIE,
        paramName = "SESSION",
        description = "로그인 세션 쿠키(HttpOnly). 입장 전 게스트도 이 세션으로 구분한다. 인증 방식은 팀 확인 전이다.")
@SecurityScheme(
        name = "roomToken",
        type = SecuritySchemeType.HTTP,
        scheme = "bearer",
        description = "입장 응답의 `room_token`. 방 안 API는 회원과 게스트 모두 이 토큰을 쓴다.")
@SecurityScheme(
        name = "workerToken",
        type = SecuritySchemeType.HTTP,
        scheme = "bearer",
        description = "통역 워커가 /internal/** 요청에 사용하는 서버 간 토큰. 브라우저에 입력하지 않는다.")
@SecurityScheme(
        name = "livekitSignature",
        type = SecuritySchemeType.APIKEY,
        in = SecuritySchemeIn.HEADER,
        paramName = "Authorization",
        description = "LiveKit이 서명한 JWT. 본문의 SHA-256 해시가 들어 있다.")
class OpenApiConfig {

    private static final Pattern ERROR_CODE = Pattern.compile("`([A-Z_]+)`");

    private static final String COMMON_ERRORS =
            """
            여러 API에서 공통으로 발생하는 오류

            - 401 `LOGIN_REQUIRED`: 로그인 세션이 없거나 만료됨
            - 401 `ROOM_TOKEN_INVALID`: 방 안 API의 `room_token`이 없거나 무효함(만료, 퇴장, 내보내짐)
            - 403 `FORBIDDEN`: 권한이 없거나 다른 방의 `room_token`을 사용함
            - 404 `NOT_FOUND`: 대상이 없음
            - 422 `INVALID_REQUEST`: 필수 필드 누락, 형식 오류
            - 429 `TOO_MANY_REQUESTS`: 요청 횟수 초과
            - 500 `INTERNAL_ERROR`: 서버 내부 오류\
            """;

    /** springdoc 은 자체 매퍼를 써서 필드 이름을 camelCase 로 적는다. 실제 응답과 같은 매퍼를 넘긴다. */
    @Bean
    ModelResolver modelResolver(JsonMapper json, ObjectMapperProvider springdoc) {
        return new ModelResolver(json).openapi31(springdoc.isOpenapi31());
    }

    /** springdoc 의 기본 빈은 camelCase 이름으로 찾아 snake_case 필드의 @Nullable 을 놓친다. */
    @Bean
    JavaNullablePropertyCustomizer nullableProperties(
            JsonMapper json, SpringDocConfigProperties properties) {
        return new JavaNullablePropertyCustomizer(
                new ObjectMapperProvider(properties) {
                    @Override
                    public ObjectMapper jsonMapper() {
                        return json;
                    }
                });
    }

    /** 실패 응답의 본문은 모두 같으므로 API마다 적지 않고 여기서 붙인다. */
    @Bean
    GlobalOperationCustomizer errorResponses() {
        return (operation, handler) -> {
            var responses = operation.getResponses();
            responses.addApiResponse("default", new ApiResponse().description(COMMON_ERRORS));
            responses.forEach((status, response) -> {
                if (status.startsWith("4") || status.startsWith("5") || status.equals("default")) {
                    response.setContent(errorBody(response.getDescription()));
                }
            });
            return operation;
        };
    }

    /** 예시의 code 는 응답 설명에 가장 먼저 적힌 오류 코드를 쓴다. */
    private static Content errorBody(String description) {
        var code =
                ERROR_CODE
                        .matcher(Objects.toString(description, ""))
                        .results()
                        .findFirst()
                        .map(match -> match.group(1))
                        .orElse("ERROR_CODE");
        var error =
                new JsonSchema()
                        .typesItem("object")
                        .addProperty("code", new JsonSchema().typesItem("string"))
                        .addProperty("message", new JsonSchema().typesItem("string"))
                        .required(List.of("code", "message"))
                        .example(Map.of("code", code, "message", "사람이 읽는 설명"));
        return new Content().addMediaType("application/json", new MediaType().schema(error));
    }
}
