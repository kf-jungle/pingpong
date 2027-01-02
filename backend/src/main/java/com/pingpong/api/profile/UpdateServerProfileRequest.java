package com.pingpong.api.profile;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;

/** 생략과 null은 그대로 두고, 빈 문자열은 지워 기본 프로필을 쓴다. */
record UpdateServerProfileRequest(
        @Nullable @Schema(description = "서버 닉네임 1~20자. 빈 문자열이면 기본 닉네임을 쓴다", example = "힐러민수")
                String nickname,
        @Nullable @Schema(description = "서버 자기소개 190자 이하. 빈 문자열이면 기본 자기소개를 쓴다") String bio,
        @Nullable @Schema(description = "화면에 보이는 회원 ID. 로그인한 회원과 다르면 거부한다")
                String expectedUserId) {}
