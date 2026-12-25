package com.pingpong.api.common.error;

/** 요청을 거절할 때 던진다. 예: throw new ApiException(ErrorCode.ROOM_FULL) */
public class ApiException extends RuntimeException {

    private final ErrorCode errorCode;

    public ApiException(ErrorCode errorCode) {
        super(errorCode.name());
        this.errorCode = errorCode;
    }

    public ErrorCode errorCode() {
        return errorCode;
    }
}
