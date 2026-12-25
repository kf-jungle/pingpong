package com.pingpong.api;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** 테스트마다 진짜 PostgreSQL 과 Redis 를 Docker 로 띄운다. 버전은 compose.yaml 과 맞춘다. */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgresContainer() {
        return new PostgreSQLContainer(DockerImageName.parse("postgres:17-alpine"));
    }

    @Bean
    GenericContainer<?> redisContainer() {
        return new GenericContainer<>(DockerImageName.parse("redis:8.4-alpine"))
                .withExposedPorts(6379);
    }

    // @ServiceConnection 을 써도 REDIS_URL 이 없으면 주소 해석에서 실패한다. 그래서 주소를 직접 넣는다.
    @Bean
    DynamicPropertyRegistrar redisUrl(GenericContainer<?> redisContainer) {
        return registry ->
                registry.add(
                        "spring.data.redis.url",
                        () ->
                                "redis://"
                                        + redisContainer.getHost()
                                        + ":"
                                        + redisContainer.getMappedPort(6379));
    }

    // CI 에는 .env 가 없다.
    @Bean
    DynamicPropertyRegistrar livekitKeys() {
        return registry -> {
            registry.add("livekit.api-key", () -> "devkey");
            registry.add("livekit.api-secret", () -> "secret");
        };
    }
}
