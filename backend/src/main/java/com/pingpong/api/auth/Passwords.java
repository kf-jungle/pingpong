package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.stereotype.Component;

/** 비밀번호 규칙과 해시. */
@Component
class Passwords {
    private static final int MIN_LENGTH = 10;
    private static final int MAX_LENGTH = 64;
    private static final int MIN_DISTINCT = 4;
    // 한글을 자모로 나눠 보내는 기기에서도 64자가 들어가고 남는다.
    private static final int MAX_INPUT = 1000;
    private static final int WAIT_SECONDS = 3;

    // 유출 목록에서 자주 나오는 10자 이상의 값과 자판 순서다.
    private static final Set<String> COMMON =
            Set.of(
                    "1234567890",
                    "0123456789",
                    "9876543210",
                    "0987654321",
                    "12345678910",
                    "123456789a",
                    "a123456789",
                    "1q2w3e4r5t",
                    "1q2w3e4r5t6y",
                    "q1w2e3r4t5",
                    "q1w2e3r4t5y6",
                    "1qaz2wsx3edc",
                    "qazwsxedcrfv",
                    "zaq12wsxcde3",
                    "qwer1234qwer",
                    "1234qwer1234",
                    "asdf1234asdf",
                    "1234567890qwertyuiop",
                    // 영문 자판으로 친 "안녕하세요"
                    "dkssudgktpdy");
    // 뒤에 숫자나 기호만 붙인 것도 쉽게 추측된다. 예: password1234!
    private static final Set<String> COMMON_WORDS =
            Set.of(
                    "abc",
                    "abcd",
                    "abcdefghij",
                    "admin",
                    "administrator",
                    "asdf",
                    "asdfghjkl",
                    "football",
                    "iloveyou",
                    "letmein",
                    "password",
                    "passw0rd",
                    "p@ssw0rd",
                    "pingpong",
                    "princess",
                    "qwer",
                    "qwerty",
                    "qwertyuiop",
                    "sunshine",
                    "superman",
                    "test",
                    "welcome",
                    "zxcvbnm",
                    // 영문 자판으로 친 "안녕", "비밀번호", "사랑해"
                    "dkssud",
                    "qlalfqjsgh",
                    "tkfkdgo");

    // OWASP 권장값(메모리 19MiB, 반복 2회, 병렬 1). Spring 의 기본 설정은 메모리가 이보다 적다.
    private final Argon2PasswordEncoder encoder = new Argon2PasswordEncoder(16, 32, 1, 19456, 2);
    private final String nobody = encoder.encode("nobody");
    // 로그인 요청이 몰려도 방 입장과 통화 API 가 쓸 CPU 를 남긴다.
    private final Semaphore slots =
            new Semaphore(Math.max(1, Runtime.getRuntime().availableProcessors() / 2));

    /** 해시를 계산하는 일은 이 안에서 한다. 자리가 나지 않으면 횟수를 세거나 인증번호를 쓰기 전에 거절한다. */
    <T> T limited(Supplier<T> work) {
        try {
            if (!slots.tryAcquire(WAIT_SECONDS, TimeUnit.SECONDS)) {
                throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
        }
        try {
            return work.get();
        } finally {
            slots.release();
        }
    }

    String hash(String password) {
        return encoder.encode(normalize(password));
    }

    /** 비밀번호가 없는 계정이나 없는 계정도 똑같이 계산한다. 응답 시간으로 가입 여부를 알아낼 수 없게 하기 위해서다. */
    boolean matches(String password, @Nullable String hash) {
        boolean same = encoder.matches(normalize(password), hash == null ? nobody : hash);
        return same && hash != null;
    }

    static void check(String password, String email) {
        var value = normalize(password);
        int length = value.codePointCount(0, value.length());
        if (length < MIN_LENGTH || length > MAX_LENGTH) {
            throw new ApiException(ErrorCode.PASSWORD_NOT_ALLOWED);
        }
        var lower = value.toLowerCase(Locale.ROOT);
        // 걸리는 시간이 길이의 제곱으로 늘어난다. 길이를 확인하기 전에 부르지 않는다.
        var word = lower.replaceAll("^[^a-z]+|[^a-z]+$", "");
        if (value.codePoints().distinct().count() < MIN_DISTINCT
                || COMMON.contains(lower)
                || COMMON_WORDS.contains(word)
                || lower.equals(email)
                || lower.equals(email.substring(0, email.indexOf('@')))) {
            throw new ApiException(ErrorCode.PASSWORD_NOT_ALLOWED);
        }
    }

    // 한글 등은 기기마다 같은 글자를 다른 바이트로 보낼 수 있다.
    private static String normalize(String password) {
        // 로그인하지 않은 사람이 아주 긴 값을 보내 서버를 붙잡지 못하게 한다. 빈 값은 규칙에도 해시에도 맞지 않는다.
        if (password.length() > MAX_INPUT) return "";
        return Normalizer.normalize(password, Normalizer.Form.NFKC);
    }
}
