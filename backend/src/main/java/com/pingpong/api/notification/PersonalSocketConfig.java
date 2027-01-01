package com.pingpong.api.notification;

import java.util.List;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.support.HttpSessionHandshakeInterceptor;

@Configuration
class PersonalSocketConfig implements WebSocketConfigurer {
    private final PersonalSocket socket;

    PersonalSocketConfig(PersonalSocket socket) {
        this.socket = socket;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // 회원 쿠키를 사용하므로 방 소켓의 개발용 와일드카드를 상속하지 않는다.
        var session = new HttpSessionHandshakeInterceptor(List.of());
        session.setCreateSession(false);
        registry.addHandler(socket, "/ws/me")
                .addInterceptors(session)
                .setAllowedOrigins("https://ping-pong.tech");
    }
}
