package com.pingpong.api.common;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import org.jspecify.annotations.Nullable;

/** 방 이름과 닉네임의 공통 규칙. 계정 닉네임으로 방에 들어가므로 두 곳의 규칙이 같아야 한다. */
public final class Names {
    public static final int MAX_NICKNAME_LENGTH = 20;

    private Names() {}

    // 웹 String.trim()과 같은 공백을 제거한다.
    public static String trim(String value) {
        int start = 0;
        int end = value.length();
        while (start < end && isSpace(value.charAt(start))) start++;
        while (start < end && isSpace(value.charAt(end - 1))) end--;
        return value.substring(start, end);
    }

    public static boolean invalid(String value, int maxLength) {
        var name = trim(value);
        return name.isEmpty() || name.length() > maxLength || name.indexOf('\0') >= 0;
    }

    public static String nickname(@Nullable String value) {
        if (value == null || invalid(value, MAX_NICKNAME_LENGTH)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        return trim(value);
    }

    private static boolean isSpace(char c) {
        return Character.isSpaceChar(c) || (c >= '\t' && c <= '\r') || c == '\uFEFF';
    }
}
