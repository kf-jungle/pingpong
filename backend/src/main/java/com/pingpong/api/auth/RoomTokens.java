package com.pingpong.api.auth;

/** 입장 응답에 넣는 토큰. 로그에 남기지 않는다. */
public record RoomTokens(String roomToken, String livekitToken) {}
