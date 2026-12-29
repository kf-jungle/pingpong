package com.pingpong.api.common.error;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerMapping;

/** 인증 필터 이전부터 요청을 측정한다. 경로·헤더·예외 메시지는 기록하지 않는다. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
final class RequestDiagnostics extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(RequestDiagnostics.class);

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long start = System.nanoTime();
        boolean completed = false;
        try {
            chain.doFilter(request, response);
            completed = true;
        } finally {
            int status = completed ? response.getStatus() : 500;
            if (status >= 500 || status == 429) {
                Object handler =
                        request.getAttribute(HandlerMapping.BEST_MATCHING_HANDLER_ATTRIBUTE);
                String operation =
                        handler instanceof HandlerMethod method
                                ? method.getBeanType().getSimpleName()
                                        + "."
                                        + method.getMethod().getName()
                                : "unknown";
                log.warn(
                        "PP45_HTTP {} {} {} {}",
                        UUID.randomUUID(),
                        operation,
                        status,
                        TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start));
            }
        }
    }
}
