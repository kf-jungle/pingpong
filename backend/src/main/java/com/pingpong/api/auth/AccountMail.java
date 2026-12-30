package com.pingpong.api.auth;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.time.Duration;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.awscore.exception.AwsServiceException;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.sesv2.SesV2Client;

/** 계정 메일을 응답과 따로 보낸다. 주소와 내용은 로그에 남기지 않는다. */
@Component
class AccountMail implements AutoCloseable {
    private static final Logger log = LoggerFactory.getLogger(AccountMail.class);
    private static final int WAITING = 200;
    private static final int CLOSE_SECONDS = 10;

    private final String from;
    private final SesV2Client ses;
    private final ThreadPoolExecutor worker =
            new ThreadPoolExecutor(
                    2,
                    2,
                    0,
                    TimeUnit.SECONDS,
                    new LinkedBlockingQueue<>(WAITING),
                    Thread.ofPlatform().daemon().name("account-mail-", 0).factory());

    AccountMail(@Value("${mail.from}") String from) {
        this.from = from;
        ses =
                SesV2Client.builder()
                        .region(Region.AP_NORTHEAST_2)
                        .overrideConfiguration(c ->
                                c.apiCallTimeout(Duration.ofSeconds(10))
                                        .apiCallAttemptTimeout(Duration.ofSeconds(4)))
                        .build();
    }

    record Mail(String subject, String text) {}

    /** 보내는 주소가 없으면 인증번호를 만들기 전에 거절한다. */
    void requireSender() {
        if (from.isBlank()) throw new ApiException(ErrorCode.INTERNAL_ERROR);
    }

    /**
     * 받는 사람을 조회해 내용을 고르는 일도 응답과 따로 한다. 응답 시간으로 가입 여부를 알아낼 수 없게 하기 위해서다.
     *
     * @param mail 보낼 메일이 없으면 null
     * @return 밀린 메일이 너무 많아 받지 못했으면 false
     */
    boolean send(String to, Supplier<@Nullable Mail> mail) {
        if (from.isBlank()) return false;
        try {
            worker.execute(() -> deliver(to, mail));
            return true;
        } catch (RejectedExecutionException e) {
            log.error("계정 메일 발송 실패: 밀린 메일이 너무 많음");
            return false;
        }
    }

    private void deliver(String to, Supplier<@Nullable Mail> content) {
        try {
            var mail = content.get();
            if (mail == null) return;
            ses.sendEmail(request ->
                    request.fromEmailAddress(from)
                            .destination(d -> d.toAddresses(to))
                            .content(c ->
                                    c.simple(m ->
                                            m.subject(s -> s.charset("UTF-8").data(mail.subject()))
                                                    .body(b ->
                                                            b.text(t ->
                                                                    t.charset("UTF-8")
                                                                            .data(mail.text()))))));
        } catch (AwsServiceException e) {
            // 메시지에는 받는 주소가 들어갈 수 있어 오류 코드만 남긴다.
            log.error("계정 메일 발송 실패: {}", e.awsErrorDetails().errorCode());
        } catch (RuntimeException e) {
            log.error("계정 메일 발송 실패: {}", e.getClass().getSimpleName());
        }
    }

    @Override
    public void close() {
        worker.shutdown();
        try {
            worker.awaitTermination(CLOSE_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        ses.close();
    }
}
