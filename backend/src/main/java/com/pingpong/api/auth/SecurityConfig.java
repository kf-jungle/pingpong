package com.pingpong.api.auth;

import static org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher.pathPattern;
import static org.springframework.security.web.util.matcher.RequestMatchers.allOf;
import static org.springframework.security.web.util.matcher.RequestMatchers.not;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.security.web.context.DelegatingSecurityContextRepository;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * 방 안의 API 는 room_token 으로, 나머지는 로그인 세션으로 확인한다.
 *
 * <p>여기 적지 않은 경로는 로그인해야 쓸 수 있다. 로그인 없이 쓰는 API 를 만들면 sessionChain 에 추가한다.
 */
@Configuration
class SecurityConfig {

    private static final String ROOM = "/api/v1/rooms/{room_id}/**";

    private final HandlerExceptionResolver exceptionResolver;

    SecurityConfig(
            @Qualifier("handlerExceptionResolver") HandlerExceptionResolver exceptionResolver) {
        this.exceptionResolver = exceptionResolver;
    }

    @Bean
    @Order(1)
    SecurityFilterChain roomTokenChain(HttpSecurity http, RoomTokenService roomTokens)
            throws Exception {
        return common(http)
                // 방 초안은 방에 들어가기 전에 만들어서 room_token 이 없다.
                .securityMatcher(allOf(pathPattern(ROOM), not(pathPattern("/api/v1/rooms/draft"))))
                .sessionManagement(
                        session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .addFilterBefore(
                        new RoomTokenFilter(roomTokens), AnonymousAuthenticationFilter.class)
                .authorizeHttpRequests(requests ->
                        requests
                                // 비동기 컨트롤러가 결과를 쓸 때 다시 지나간다. 확인은 처음 요청에서 끝났다.
                                .dispatcherTypeMatchers(DispatcherType.ASYNC)
                                .permitAll()
                                .requestMatchers(ROOM)
                                .access(SecurityConfig::inRequestedRoom))
                // 로그인이 풀린 것과 구분해야 화면이 로그인 대신 방 재입장으로 보낸다.
                .exceptionHandling(handling ->
                        handling.authenticationEntryPoint((request, response, ex) ->
                                exceptionResolver.resolveException(
                                        request,
                                        response,
                                        null,
                                        new ApiException(ErrorCode.ROOM_TOKEN_INVALID))))
                .build();
    }

    /** 로그인 API 는 이 빈의 saveContext 로 로그인을 저장한다. 직접 만들어 쓰면 게스트였던 회원의 세션이 24시간으로 남는다. */
    @Bean
    SecurityContextRepository securityContextRepository(
            @Value("${spring.session.timeout}") Duration memberSessionTimeout) {
        var sessionRepository =
                new HttpSessionSecurityContextRepository() {
                    @Override
                    public void saveContext(
                            SecurityContext context,
                            HttpServletRequest request,
                            HttpServletResponse response) {
                        super.saveContext(context, request, response);
                        var session = request.getSession(false);
                        if (session != null && context.getAuthentication() != null) {
                            session.setMaxInactiveInterval((int) memberSessionTimeout.toSeconds());
                        }
                    }
                };
        return new DelegatingSecurityContextRepository(
                new RequestAttributeSecurityContextRepository(), sessionRepository);
    }

    @Bean
    SecurityFilterChain sessionChain(
            HttpSecurity http,
            SecurityContextRepository securityContextRepository,
            @Value("${VOICE_CLONE_WORKER_TOKEN:}") String cloneToken)
            throws Exception {
        return common(http)
                .securityContext(
                        context -> context.securityContextRepository(securityContextRepository))
                // 기본값은 로그인하지 않은 요청마다 Redis 에 세션을 만든다.
                .requestCache(cache -> cache.requestCache(new NullRequestCache()))
                .authorizeHttpRequests(requests ->
                        requests.dispatcherTypeMatchers(DispatcherType.ERROR)
                                .permitAll()
                                .requestMatchers("/actuator/health")
                                .permitAll()
                                // 배포 환경에서는 springdoc 을 꺼서 열리지 않는다.
                                .requestMatchers(
                                        HttpMethod.GET,
                                        "/swagger-ui.html",
                                        "/swagger-ui/**",
                                        "/v3/api-docs/**")
                                .permitAll()
                                .requestMatchers(
                                        HttpMethod.GET,
                                        "/api/v1/auth/google/**",
                                        "/api/v1/invites/{code}",
                                        "/api/v1/server-invites/{code}",
                                        "/api/v1/games",
                                        "/api/v1/glossary")
                                .permitAll()
                                .requestMatchers(
                                        HttpMethod.POST,
                                        "/api/v1/auth/email/code",
                                        "/api/v1/auth/signup",
                                        "/api/v1/auth/password/login",
                                        "/api/v1/auth/password/reset",
                                        "/api/v1/invites/{code}/join",
                                        // 로그인 대신 컨트롤러가 LiveKit 서명을 확인한다.
                                        "/api/v1/webhooks/livekit",
                                        // 게스트도 쓴다. 컨트롤러가 CurrentUser 로 누구인지 확인한다.
                                        "/api/v1/voice-samples",
                                        "/api/v1/voice-samples/{id}/preview",
                                        "/api/v1/voice-samples/{id}/recognize",
                                        // 12/30 발표까지만 게스트에게 연다. 1/6 부터 회원만 만든다(PP-48).
                                        "/api/v1/rooms")
                                .permitAll()
                                .requestMatchers(
                                        HttpMethod.DELETE,
                                        "/api/v1/voice-samples/{voice_sample_id}")
                                .permitAll()
                                // 브라우저의 WebSocket 은 헤더로 room_token 을 보낼 수 없다. 연결을 받는 쪽이 확인한다.
                                .requestMatchers(HttpMethod.GET, "/ws/rooms/{room_id}")
                                .permitAll()
                                // 복제 전용 토큰으로 허용한 두 요청 외의 내부 경로는 계속 차단한다.
                                .requestMatchers(
                                        HttpMethod.POST,
                                        "/internal/voice-clones/check",
                                        "/internal/voice-clones/synthesize")
                                .access((auth, ctx) ->
                                        new AuthorizationDecision(
                                                validCloneToken(cloneToken, ctx.getRequest())))
                                .requestMatchers("/internal/**")
                                .denyAll()
                                .anyRequest()
                                .hasRole("USER"))
                .build();
    }

    private static boolean validCloneToken(String token, HttpServletRequest request) {
        var supplied = request.getHeader("Authorization");
        return token.length() >= 32
                && !token.isBlank()
                && supplied != null
                && java.security.MessageDigest.isEqual(
                        ("Bearer " + token).getBytes(java.nio.charset.StandardCharsets.UTF_8),
                        supplied.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    private HttpSecurity common(HttpSecurity http) throws Exception {
        AccessDeniedHandler accessDenied =
                (request, response, ex) ->
                        exceptionResolver.resolveException(request, response, null, ex);
        return http
                // CSRF 토큰 대신 CrossSiteWriteFilter 로 막는다.
                .csrf(AbstractHttpConfigurer::disable)
                .addFilterAt(new CrossSiteWriteFilter(accessDenied), CsrfFilter.class)
                // 로그아웃은 /api/v1/auth/logout 으로 따로 만든다. 끄지 않으면 /logout 이 열린다.
                .logout(AbstractHttpConfigurer::disable)
                .exceptionHandling(handling ->
                        handling.authenticationEntryPoint((request, response, ex) ->
                                        exceptionResolver.resolveException(
                                                request, response, null, ex))
                                .accessDeniedHandler(accessDenied));
    }

    private static AuthorizationDecision inRequestedRoom(
            Supplier<? extends Authentication> authentication,
            RequestAuthorizationContext context) {
        return new AuthorizationDecision(
                authentication.get().getPrincipal() instanceof RoomParticipant participant
                        && participant.roomId().equals(context.getVariables().get("room_id")));
    }
}
