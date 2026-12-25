package com.pingpong.api.common.error;

import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** 모든 실패 응답의 본문. */
public record ErrorResponse(String code, String message) {

    static ResponseEntity<Object> of(ErrorCode code) {
        return of(code, code.status());
    }

    /** Spring 이나 서버가 상태 코드만 정한 오류를 명세의 코드로 바꾼다. */
    static ResponseEntity<Object> of(HttpStatusCode status) {
        // Spring 은 입력 오류를 400 으로 보지만 명세는 422 다.
        if (status.isSameCodeAs(HttpStatus.BAD_REQUEST)) {
            return of(ErrorCode.INVALID_REQUEST);
        }
        var code =
                switch (status.value()) {
                    case 401 -> ErrorCode.LOGIN_REQUIRED;
                    case 403 -> ErrorCode.FORBIDDEN;
                    case 404 -> ErrorCode.NOT_FOUND;
                    default ->
                            status.is5xxServerError()
                                    ? ErrorCode.INTERNAL_ERROR
                                    : ErrorCode.INVALID_REQUEST;
                };
        return of(code, status);
    }

    private static ResponseEntity<Object> of(ErrorCode code, HttpStatusCode status) {
        // 형식을 정해 두지 않으면 Accept 가 JSON 이 아닌 요청에는 본문이 빠진다.
        return ResponseEntity.status(status)
                .contentType(MediaType.APPLICATION_JSON)
                .body(new ErrorResponse(code.name(), code.message()));
    }
}
