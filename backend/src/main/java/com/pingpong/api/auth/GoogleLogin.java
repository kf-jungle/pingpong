package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.MemberAccounts;
import com.pingpong.api.room.MemberRooms;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Locale;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.converter.FormHttpMessageConverter;
import org.springframework.security.config.ObjectPostProcessor;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.endpoint.RestClientAuthorizationCodeTokenResponseClient;
import org.springframework.security.oauth2.client.http.OAuth2ErrorResponseErrorHandler;
import org.springframework.security.oauth2.client.oidc.authentication.OidcIdTokenDecoderFactory;
import org.springframework.security.oauth2.client.oidc.authentication.OidcIdTokenValidator;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.oauth2.client.web.OAuth2LoginAuthenticationFilter;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.security.oauth2.core.http.converter.OAuth2AccessTokenResponseHttpMessageConverter;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.jwt.JwtDecoderFactory;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy;
import org.springframework.security.web.context.NullSecurityContextRepository;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.filter.OncePerRequestFilter;

/** Google 인증을 회원 로그인 또는 가입 대기로 연결한다. */
@Configuration(proxyBeanMethods = false)
class GoogleLogin {
    private static final Logger log = LoggerFactory.getLogger(GoogleLogin.class);
    private static final String START = "/api/v1/auth/google";
    private static final String CALLBACK = START + "/callback";
    private static final Duration TIMEOUT = Duration.ofSeconds(5);

    private final MemberAccounts accounts;
    private final MemberSessions sessions;
    private final MemberRooms rooms;
    private final URI webOrigin;
    private final @Nullable ClientRegistration google;

    GoogleLogin(
            MemberAccounts accounts,
            MemberSessions sessions,
            MemberRooms rooms,
            @Value("${room.web-origin:https://ping-pong.tech}") URI webOrigin,
            @Value("${google.client-id}") String clientId,
            @Value("${google.client-secret}") String clientSecret,
            @Value("${google.redirect-uri}") String redirectUri,
            @Value("${google.issuer}") String issuer,
            @Value("${google.authorization-uri}") String authorizationUri,
            @Value("${google.token-uri}") String tokenUri,
            @Value("${google.jwk-set-uri}") String jwkSetUri) {
        this.accounts = accounts;
        this.sessions = sessions;
        this.rooms = rooms;
        this.webOrigin = webOrigin;
        this.google =
                clientId.isBlank() || clientSecret.isBlank()
                        ? null
                        : CommonOAuth2Provider.GOOGLE
                                .getBuilder("google")
                                .clientId(clientId)
                                .clientSecret(clientSecret)
                                .redirectUri(redirectUri)
                                .issuerUri(issuer)
                                .authorizationUri(authorizationUri)
                                .tokenUri(tokenUri)
                                .jwkSetUri(jwkSetUri)
                                // 이름과 사진은 쓰지 않으므로 요청하지 않는다. 필요한 값은 모두 ID 토큰에 있다.
                                .scope("openid", "email")
                                .userInfoUri(null)
                                .build();
    }

    void configure(HttpSecurity http) throws Exception {
        // 키가 없으면 AuthController 가 로그인 실패로 답한다.
        if (google == null) return;
        var registrations = new InMemoryClientRegistrationRepository(google);
        var tokens = new RestClientAuthorizationCodeTokenResponseClient();
        tokens.setRestClient(
                RestClient.builder()
                        .requestFactory(requestFactory())
                        .configureMessageConverters(converters -> {
                            converters.addCustomConverter(new FormHttpMessageConverter());
                            converters.addCustomConverter(
                                    new OAuth2AccessTokenResponseHttpMessageConverter());
                        })
                        .defaultStatusHandler(new OAuth2ErrorResponseErrorHandler())
                        .build());
        http.addFilterBefore(
                        new BeforeLoginFilter(), OAuth2AuthorizationRequestRedirectFilter.class)
                .oauth2Login(login ->
                        login.clientRegistrationRepository(registrations)
                                .authorizedClientRepository(new NoTokenStorage())
                                .authorizationEndpoint(endpoint ->
                                        endpoint.authorizationRequestResolver(
                                                new StartResolver(registrations)))
                                .redirectionEndpoint(endpoint -> endpoint.baseUri(CALLBACK))
                                .tokenEndpoint(
                                        endpoint -> endpoint.accessTokenResponseClient(tokens))
                                .successHandler(this::onSuccess)
                                .failureHandler(this::onFailure)
                                .withObjectPostProcessor(
                                        new ObjectPostProcessor<OAuth2LoginAuthenticationFilter>() {
                                            // 기본값은 가입하지 않은 Google 사용자까지 로그인한 회원으로 저장한다.
                                            @Override
                                            public <O extends OAuth2LoginAuthenticationFilter>
                                                    O postProcess(O filter) {
                                                filter.setSecurityContextRepository(
                                                        new NullSecurityContextRepository());
                                                // 먼저 세션 ID 를 바꾸면 이전 세션을 바로 지울 수 없다. signIn 에서 바꾼다.
                                                filter.setSessionAuthenticationStrategy(
                                                        new NullAuthenticatedSessionStrategy());
                                                return filter;
                                            }
                                        }));
    }

    URI screen(String name) {
        return webOrigin.resolve("/screens/" + name);
    }

    URI failed(ErrorCode code) {
        return screen("login?error=" + code.name());
    }

    private void onSuccess(
            HttpServletRequest request, HttpServletResponse response, Authentication auth)
            throws IOException {
        URI next;
        try {
            next = signIn((OidcUser) auth.getPrincipal(), request, response);
        } catch (ApiException e) {
            next = failed(e.errorCode());
        } catch (RuntimeException e) {
            log.error("Google 로그인 처리 실패: {}", e.getClass().getSimpleName());
            next = failed(ErrorCode.LOGIN_FAILED);
        }
        response.sendRedirect(next.toString());
    }

    private URI signIn(OidcUser user, HttpServletRequest request, HttpServletResponse response) {
        // 확인되지 않은 이메일로 다른 사람의 이메일을 먼저 차지하지 못하게 한다.
        if (user.getEmail() == null || !Boolean.TRUE.equals(user.getEmailVerified())) {
            return failed(ErrorCode.LOGIN_FAILED);
        }
        // 시작할 때 방에 없었어도 Google 에 다녀오는 동안 다른 탭에서 들어갔을 수 있다.
        return rooms.changeSession(
                CurrentUser.sessionRef(request.getSession()),
                () -> {
                    var member = accounts.findByGoogle(user.getSubject());
                    if (member.isPresent()) {
                        sessions.signIn(member.get(), request, response);
                        return screen("login");
                    }
                    var email = user.getEmail().toLowerCase(Locale.ROOT);
                    if (accounts.emailTaken(email)) return failed(ErrorCode.EMAIL_TAKEN);
                    PendingSignup.save(sessions.replace(request), user.getSubject(), email);
                    return screen("profile-setup");
                });
    }

    private void onFailure(
            HttpServletRequest request, HttpServletResponse response, AuthenticationException e)
            throws IOException {
        // 메시지에는 Google 응답 내용이 들어갈 수 있어 오류 이름만 남긴다.
        log.warn(
                "Google 로그인 실패: {}",
                e instanceof OAuth2AuthenticationException oauth
                                && oauth.getError().getErrorCode().matches("[a-z_]{1,64}")
                        ? oauth.getError().getErrorCode()
                        : e.getClass().getSimpleName());
        response.sendRedirect(failed(ErrorCode.LOGIN_FAILED).toString());
    }

    @Bean
    JwtDecoderFactory<ClientRegistration> googleIdTokenDecoder() {
        var rest = new RestTemplate(requestFactory());
        return registration -> {
            var decoder =
                    NimbusJwtDecoder.withJwkSetUri(registration.getProviderDetails().getJwkSetUri())
                            .restOperations(rest)
                            .build();
            decoder.setClaimSetConverter(
                    OidcIdTokenDecoderFactory.createDefaultClaimTypeConverter());
            decoder.setJwtValidator(
                    new DelegatingOAuth2TokenValidator<>(
                            new JwtTimestampValidator(), new OidcIdTokenValidator(registration)));
            return decoder;
        };
    }

    private static JdkClientHttpRequestFactory requestFactory() {
        var factory =
                new JdkClientHttpRequestFactory(
                        HttpClient.newBuilder().connectTimeout(TIMEOUT).build());
        factory.setReadTimeout(TIMEOUT);
        return factory;
    }

    /** 로그인하면 세션 ID 가 바뀌어 게스트로 들어간 방에 돌아갈 수 없다. 바뀌기 전에 막는다. */
    private final class BeforeLoginFilter extends OncePerRequestFilter {
        @Override
        protected boolean shouldNotFilter(HttpServletRequest request) {
            var path = request.getServletPath();
            return !path.equals(START) && !path.equals(CALLBACK);
        }

        @Override
        protected void doFilterInternal(
                HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            var member = SecurityContextHolder.getContext().getAuthentication();
            var user = CurrentUser.existing(request, member);
            if (user.isPresent() && rooms.activeHere(user.get().ownerSessionRef())) {
                response.sendRedirect(failed(ErrorCode.LEAVE_ROOM_FIRST).toString());
                return;
            }
            // 로그인을 시작만 하고 떠난 사람의 세션이 회원 세션만큼 남지 않게 한다.
            if (user.isEmpty()) {
                request.getSession()
                        .setMaxInactiveInterval((int) PendingSignup.LIFETIME.toSeconds());
            }
            chain.doFilter(request, response);
        }
    }

    /** 기본 구현은 /auth/ 아래의 다른 API 도 로그인 시작으로 본다. 정해진 주소만 받는다. */
    private static final class StartResolver implements OAuth2AuthorizationRequestResolver {
        private final DefaultOAuth2AuthorizationRequestResolver delegate;

        StartResolver(ClientRegistrationRepository registrations) {
            delegate = new DefaultOAuth2AuthorizationRequestResolver(registrations, START);
            // 로그아웃한 뒤 다른 Google 계정을 고를 수 있어야 한다.
            delegate.setAuthorizationRequestCustomizer(request ->
                    request.additionalParameters(params -> params.put("prompt", "select_account")));
        }

        @Override
        public @Nullable OAuth2AuthorizationRequest resolve(HttpServletRequest request) {
            return "GET".equals(request.getMethod()) && START.equals(request.getServletPath())
                    ? delegate.resolve(request, "google")
                    : null;
        }

        @Override
        public @Nullable OAuth2AuthorizationRequest resolve(
                HttpServletRequest request, String registrationId) {
            return null;
        }
    }

    /** 로그인할 때만 Google 을 부르므로 액세스 토큰을 보관하지 않는다. */
    private static final class NoTokenStorage implements OAuth2AuthorizedClientRepository {
        @Override
        public <T extends OAuth2AuthorizedClient> @Nullable T loadAuthorizedClient(
                String id, Authentication principal, HttpServletRequest request) {
            return null;
        }

        @Override
        public void saveAuthorizedClient(
                OAuth2AuthorizedClient client,
                Authentication principal,
                HttpServletRequest request,
                HttpServletResponse response) {}

        @Override
        public void removeAuthorizedClient(
                String id,
                Authentication principal,
                HttpServletRequest request,
                HttpServletResponse response) {}
    }
}
