package com.pingpong.api.auth;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/** 방 생성 전 세션 발급을 로컬에서만 모의한다. 세션 쿠키는 실제 인증 흐름과 동일하다. */
@Profile("pp14-mock & !prod")
@RestController
class MockGuestSessionController {

    static final String PATH = "/api/v1/dev/guest-session";

    @PostMapping(PATH)
    ResponseEntity<Void> prepare(HttpServletRequest request) {
        CurrentUser.of(request);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
}
