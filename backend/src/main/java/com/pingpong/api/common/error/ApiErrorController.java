package com.pingpong.api.common.error;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 컨트롤러에 닿기 전에 필터나 서버에서 난 오류(예: 세션을 읽다가 Redis 연결 실패)도 같은 형식으로 응답한다. */
@RestController
class ApiErrorController implements ErrorController {

    @RequestMapping("/error")
    ResponseEntity<Object> error(HttpServletRequest request) {
        var status = (Integer) request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        // 오류가 아니라 /error 를 직접 부른 경우다.
        return status == null
                ? ErrorResponse.of(ErrorCode.NOT_FOUND)
                : ErrorResponse.of(HttpStatusCode.valueOf(status));
    }
}
