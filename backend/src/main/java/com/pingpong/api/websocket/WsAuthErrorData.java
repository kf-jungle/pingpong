package com.pingpong.api.websocket;

import com.pingpong.api.common.error.ErrorCode;

public record WsAuthErrorData(String code, String message) {

    public static WsAuthErrorData of(ErrorCode errorCode) {
        return new WsAuthErrorData(errorCode.name(), errorCode.message());
    }
}
