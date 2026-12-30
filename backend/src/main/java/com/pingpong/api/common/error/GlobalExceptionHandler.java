package com.pingpong.api.common.error;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * 예외를 공통 오류 응답으로 바꾼다. 인증 필터의 거절도 SecurityConfig 를 거쳐 여기로 온다.
 *
 * <p>요청 경로에 초대 코드가 들어가므로 로그에 경로를 남기지 않는다.
 */
@ControllerAdvice
class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    @ExceptionHandler
    ResponseEntity<Object> handle(ApiException ex, HttpServletRequest request) {
        request.setAttribute(RequestDiagnostics.CODE, ex.errorCode());
        if (ex.errorCode().status().is5xxServerError()) {
            logger.error("요청 처리 실패", ex);
        }
        return ErrorResponse.of(ex.errorCode());
    }

    @ExceptionHandler
    ResponseEntity<Object> handle(AuthenticationException ex) {
        return ErrorResponse.of(ErrorCode.LOGIN_REQUIRED);
    }

    @ExceptionHandler
    ResponseEntity<Object> handle(AccessDeniedException ex) {
        return ErrorResponse.of(ErrorCode.FORBIDDEN);
    }

    @ExceptionHandler
    ResponseEntity<Object> handleUnexpected(Exception ex, HttpServletRequest request) {
        request.setAttribute(RequestDiagnostics.CODE, ErrorCode.INTERNAL_ERROR);
        logger.error("처리하지 못한 예외", ex);
        return ErrorResponse.of(ErrorCode.INTERNAL_ERROR);
    }

    /** 입력 검증 실패, 읽을 수 없는 JSON, 없는 경로처럼 Spring 이 던지는 예외가 모두 여기를 지난다. */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception ex,
            Object body,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        if (status.is5xxServerError()) {
            logger.error("요청 처리 실패", ex);
        }
        var error = ErrorResponse.of(status);
        var merged = new HttpHeaders(headers);
        merged.putAll(error.getHeaders());
        return super.handleExceptionInternal(
                ex, error.getBody(), merged, error.getStatusCode(), request);
    }
}
