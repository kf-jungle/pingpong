package com.pingpong.api.server;

/** 새 멤버가 들어왔다. 이미 들어온 멤버가 다시 요청하면 보내지 않는다. 가입과 같은 트랜잭션에서 처리한다. */
public record MemberJoined(String serverId, String userId) {}
