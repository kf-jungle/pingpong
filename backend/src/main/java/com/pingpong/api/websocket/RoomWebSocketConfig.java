package com.pingpong.api.websocket;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
class RoomWebSocketConfig implements WebSocketConfigurer {

    private final RoomWebSocketHandler roomWebSocketHandler;
    private final String[] allowedOriginPatterns;

    RoomWebSocketConfig(
            RoomWebSocketHandler roomWebSocketHandler,
            @Value("${pingpong.websocket.allowed-origin-patterns:*}")
                    String[] allowedOriginPatterns) {
        this.roomWebSocketHandler = roomWebSocketHandler;
        this.allowedOriginPatterns = allowedOriginPatterns;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // /ws/rooms/{room_id}는 쿠키 대신 첫 메시지 room_token으로 인증하며, 배포 환경에서는 설정값으로 출처를 제한한다.
        registry.addHandler(roomWebSocketHandler, "/ws/rooms/{room_id}")
                .setAllowedOriginPatterns(allowedOriginPatterns);
    }
}
