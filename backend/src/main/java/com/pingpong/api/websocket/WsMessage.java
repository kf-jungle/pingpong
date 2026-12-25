package com.pingpong.api.websocket;

/** 모든 WebSocket 이벤트의 공통 봉투. */
public record WsMessage<T>(String type, T data) {}
