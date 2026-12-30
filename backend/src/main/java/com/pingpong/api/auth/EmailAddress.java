package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.regex.Pattern;

/** 이메일 가입과 로그인에서 같은 주소를 같은 값으로 다룬다. */
final class EmailAddress {
    // 모양이 비슷한 다른 문자로 남의 주소를 흉내 내지 못하게 영문 주소만 받는다. SES 도 @ 앞의 다른 문자를 받지 않는다.
    private static final Pattern ALLOWED =
            Pattern.compile("[!-?A-~]{1,64}@([A-Za-z0-9-]{1,63}\\.)+[A-Za-z0-9-]{2,63}");
    private static final int MAX_LENGTH = 254;

    private EmailAddress() {}

    static String normalize(String value) {
        var email = value.strip();
        if (email.length() > MAX_LENGTH || !ALLOWED.matcher(email).matches()) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        return email.toLowerCase(Locale.ROOT);
    }

    /** 저장소의 키에 주소를 그대로 남기지 않기 위한 값. */
    static String hash(String email) {
        return sha256(email);
    }

    static String sha256(String value) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
