package com.pingpong.api.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

import com.pingpong.api.auth.MemberSessions;
import com.pingpong.api.chat.*;
import com.pingpong.api.common.Lang;
import com.pingpong.api.server.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.MapSession;
import org.springframework.session.MapSessionRepository;
import org.springframework.web.socket.*;
import org.springframework.web.socket.server.support.HttpSessionHandshakeInterceptor;
import tools.jackson.databind.json.JsonMapper;

class PersonalSocketTests {
    @Test
    void pingFailureOnlyRemovesFailedConnection() throws Exception {
        var sessions = new MapSessionRepository(new HashMap<>());
        var session = new MapSession();
        var auth = UsernamePasswordAuthenticationToken.authenticated("u2", null, List.of());
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(auth));
        sessions.save(session);
        var members = mock(MemberSessions.class);
        when(members.current(eq("u2"), any())).thenReturn(true);
        var socket =
                new PersonalSocket(
                        sessions, members, mock(ChannelAccess.class), JsonMapper.builder().build());
        var broken = mock(WebSocketSession.class);
        var working = mock(WebSocketSession.class);
        for (var ws : List.of(broken, working)) {
            when(ws.getId()).thenReturn(ws == broken ? "broken" : "working");
            when(ws.getPrincipal()).thenReturn(auth);
            when(ws.isOpen()).thenReturn(true);
            when(ws.getAttributes())
                    .thenReturn(
                            Map.of(
                                    HttpSessionHandshakeInterceptor.HTTP_SESSION_ID_ATTR_NAME,
                                    session.getId()));
            socket.afterConnectionEstablished(ws);
        }
        doThrow(new java.io.IOException()).when(broken).sendMessage(any());
        socket.pingRegisteredSessions();
        socket.pingRegisteredSessions();
        verify(broken).close(CloseStatus.SERVER_ERROR);
        verify(broken).sendMessage(isA(PingMessage.class));
        verify(working, times(2)).sendMessage(isA(PingMessage.class));
        socket.afterConnectionClosed(working, CloseStatus.NORMAL);
        socket.pingRegisteredSessions();
        verify(working, times(2)).sendMessage(any());
    }

    @Test
    void checksMembershipAndSessionOnDelivery() throws Exception {
        var sessions = new MapSessionRepository(new HashMap<>());
        var session = new MapSession();
        var auth = UsernamePasswordAuthenticationToken.authenticated("u2", null, List.of());
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
                new SecurityContextImpl(auth));
        sessions.save(session);
        var access = mock(ChannelAccess.class);
        var members = mock(MemberSessions.class);
        when(members.current(eq("u2"), any())).thenReturn(true);
        var socket = new PersonalSocket(sessions, members, access, JsonMapper.builder().build());
        var ws = mock(WebSocketSession.class);
        when(ws.getId()).thenReturn("ws");
        when(ws.getPrincipal()).thenReturn(auth);
        when(ws.getAttributes())
                .thenReturn(
                        Map.of(
                                HttpSessionHandshakeInterceptor.HTTP_SESSION_ID_ATTR_NAME,
                                session.getId()));
        socket.afterConnectionEstablished(ws);
        var msg =
                new MessageResponse(
                        "m",
                        "c",
                        new MessageAuthor("u1", "작성자"),
                        "안녕 <@u2>",
                        Lang.KO,
                        null,
                        null,
                        List.of(),
                        List.of(),
                        false,
                        null,
                        Instant.now(),
                        "1",
                        null,
                        null,
                        null,
                        0,
                        null,
                        0,
                        false,
                        false,
                        false,
                        false,
                        null);
        socket.deliver("u2", msg, "0001");
        verify(ws, never()).sendMessage(any());
        when(access.can("u2", "c", ChannelPermission.READ)).thenReturn(true);
        socket.deliver("u3", msg, "0001");
        socket.deliver("u2", msg, "0001");
        var messages = ArgumentCaptor.forClass(TextMessage.class);
        verify(ws, times(2)).sendMessage(messages.capture());
        assertThat(messages.getAllValues().get(0).getPayload()).contains("message.created");
        assertThat(messages.getValue().getPayload()).contains("mention.created", "message_id");
        sessions.deleteById(session.getId());
        socket.deliver("u2", msg, "0001");
        verify(ws).close(CloseStatus.POLICY_VIOLATION);
        verify(ws, times(2)).sendMessage(any());
    }
}
