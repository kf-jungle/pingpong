package com.pingpong.api.common;

import io.swagger.v3.core.jackson.ModelResolver;
import org.springdoc.core.providers.ObjectMapperProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

@Configuration
class OpenApiConfig {

    /** springdoc 은 자체 매퍼를 써서 필드 이름을 camelCase 로 적는다. 실제 응답과 같은 매퍼를 넘긴다. */
    @Bean
    ModelResolver modelResolver(JsonMapper json, ObjectMapperProvider springdoc) {
        return new ModelResolver(json).openapi31(springdoc.isOpenapi31());
    }
}
