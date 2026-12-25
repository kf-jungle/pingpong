package com.pingpong.api.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 다른 사이트가 사용자의 브라우저로 보낸 쓰기 요청(CSRF)을 막는다.
 *
 * <p>Sec-Fetch-Site 는 브라우저가 직접 넣고 페이지의 스크립트는 바꿀 수 없다. LiveKit 웹훅과 통역 워커처럼 브라우저가 아닌 쪽은 이 헤더를 보내지
 * 않으므로 경로별 예외가 필요 없다.
 */
class CrossSiteWriteFilter extends OncePerRequestFilter {

    private static final Set<String> READ_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");

    private final AccessDeniedHandler accessDenied;

    CrossSiteWriteFilter(AccessDeniedHandler accessDenied) {
        this.accessDenied = accessDenied;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!READ_METHODS.contains(request.getMethod())
                && "cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
            accessDenied.handle(request, response, new AccessDeniedException("cross-site write"));
            return;
        }
        chain.doFilter(request, response);
    }
}
