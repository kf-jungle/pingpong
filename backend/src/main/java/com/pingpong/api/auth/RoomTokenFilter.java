package com.pingpong.api.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** Authorization 헤더의 room_token 으로 참여자를 알아낸다. 들여보낼지는 SecurityConfig 가 정한다. */
class RoomTokenFilter extends OncePerRequestFilter {

    private static final String BEARER = "Bearer ";

    private final RoomTokenService roomTokens;

    RoomTokenFilter(RoomTokenService roomTokens) {
        this.roomTokens = roomTokens;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header != null && header.regionMatches(true, 0, BEARER, 0, BEARER.length())) {
            roomTokens.find(header.substring(BEARER.length())).ifPresent(RoomTokenFilter::signIn);
        }
        chain.doFilter(request, response);
    }

    private static void signIn(RoomParticipant participant) {
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(participant, null, List.of()));
        SecurityContextHolder.setContext(context);
    }
}
