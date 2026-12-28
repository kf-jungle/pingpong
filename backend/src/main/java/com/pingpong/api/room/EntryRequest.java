package com.pingpong.api.room;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.json.JsonMapper;

record EntryRequest(UUID id, byte[] fingerprint) {
    static final String UUID_V4 =
            "(?i)[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

    // 웹 String.trim()과 같은 공백을 제거한다. 요청 지문에는 받은 원문을 유지한다.
    static String trimName(String value) {
        int start = 0;
        int end = value.length();
        while (start < end && isSpace(value.charAt(start))) start++;
        while (start < end && isSpace(value.charAt(end - 1))) end--;
        return value.substring(start, end);
    }

    private static boolean isSpace(char c) {
        return Character.isSpaceChar(c) || (c >= '\t' && c <= '\r') || c == '\uFEFF';
    }

    // JSON 필드 순서와 무관하게 검증된 요청과 대상만 비교한다. 초대 코드나 닉네임은 따로 보관하지 않는다.
    static @Nullable EntryRequest of(@Nullable String id, String target, Object body) {
        if (id == null) return null;
        try {
            var bytes = JsonMapper.shared().writeValueAsBytes(new Object[] {target, body});
            return new EntryRequest(
                    UUID.fromString(id), MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
