package com.pingpong.api.voice;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class VoiceSampleService {
    private static final Logger log = LoggerFactory.getLogger(VoiceSampleService.class);
    private final JdbcClient db;
    private final VoiceStorage storage;

    private final TransactionTemplate transactions;
    private final ThreadPoolTaskScheduler cleanupScheduler = new ThreadPoolTaskScheduler();

    VoiceSampleService(JdbcClient db, VoiceStorage storage, TransactionTemplate transactions) {
        this.transactions = transactions;
        this.db = db;
        this.storage = storage;
    }

    private static String owner(CurrentUser user) {
        return user.type() == CurrentUser.Type.GUEST ? user.guestId() : user.userId();
    }

    CreateVoiceSampleResponse create(CurrentUser user, CreateVoiceSampleRequest input) {
        String id = "vs_" + UUID.randomUUID();
        var result = storage.sign(id, input);
        transactions.executeWithoutResult(status -> {
            // 다른 요청의 등록이 끝난 뒤 새 스냅샷으로 개수를 센다. 잠금은 이 소유자에게만 적용한다.
            db.sql("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))")
                    .param("voice:" + user.type() + ":" + owner(user))
                    .query()
                    .singleRow();
            int inserted =
                    db.sql(
                                    """
                                    INSERT INTO voice_uploads
                                        (sample_id, owner_type, owner_id, content_type, size_bytes, expires_at, purge_at)
                                    SELECT ?, ?, ?, ?, ?, ?, now() + interval '1 hour'
                                    WHERE (SELECT count(*) FROM voice_uploads
                                        WHERE owner_type = ? AND owner_id = ? AND expires_at > now()) < 10
                                    """)
                            .params(
                                    id,
                                    user.type().name(),
                                    owner(user),
                                    input.contentType(),
                                    input.sizeBytes(),
                                    result.expiresAt().atOffset(ZoneOffset.UTC),
                                    user.type().name(),
                                    owner(user))
                            .update();
            if (inserted == 0) throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
        });
        return result;
    }

    // 입장 처리가 이 검사를 통과한 샘플만 참여자에 연결한다. 복제 준비 완료와는 별개다.
    public void verifyUpload(CurrentUser user, String id) {
        var upload = activeUpload(user, id);
        storage.verify(id, upload.size(), upload.type());
        // S3 응답을 기다리는 동안 철회되거나 만료됐을 수 있다.
        activeUpload(user, id);
    }

    private record Upload(long size, String type) {}

    private Upload activeUpload(CurrentUser user, String id) {
        return db.sql(
                        """
                        SELECT size_bytes, content_type FROM voice_uploads
                        WHERE sample_id = ? AND owner_type = ? AND owner_id = ? AND NOT deleted AND purge_at > now()
                        """)
                .params(id, user.type().name(), owner(user))
                .query((rs, row) -> new Upload(rs.getLong(1), rs.getString(2)))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.VOICE_SAMPLE_INVALID));
    }

    void delete(CurrentUser user, String id) {
        // 먼저 사용을 차단한다. 이미 발급한 주소의 만료 후에도 한 번 더 지운다.
        int matched =
                db.sql(
                                """
                                UPDATE voice_uploads SET deleted = true, purge_at = least(purge_at, now())
                                WHERE sample_id = ? AND owner_type = ? AND owner_id = ?
                                """)
                        .params(id, user.type().name(), owner(user))
                        .update();
        if (matched == 0) throw new ApiException(ErrorCode.NOT_FOUND);
        purge(id);
    }

    private void purge(String id) {
        storage.delete(id);
        db.sql(
                        "DELETE FROM voice_uploads WHERE sample_id = ? AND expires_at < now() - interval '1 minute'")
                .param(id)
                .update();
        db.sql(
                        "UPDATE voice_uploads SET deleted = true, purge_at = expires_at + interval '1 minute' WHERE sample_id = ?")
                .param(id)
                .update();
    }

    // S3 지연으로 동의 변경 등 다른 주기 작업이 밀리지 않게 한다.
    @PostConstruct
    void startCleanup() {
        cleanupScheduler.setThreadNamePrefix("voice-cleanup-");
        cleanupScheduler.initialize();
        cleanupScheduler.scheduleWithFixedDelay(this::cleanUp, Duration.ofSeconds(30));
    }

    @PreDestroy
    void stopCleanup() {
        cleanupScheduler.shutdown();
    }

    void cleanUp() {
        var ids =
                db.sql(
                                """
                                SELECT v.sample_id FROM voice_uploads v
                                WHERE v.purge_at <= now() OR (NOT v.deleted AND v.owner_type = 'GUEST' AND EXISTS (
                                    SELECT 1 FROM participants p WHERE p.voice_sample_id = v.sample_id
                                    AND p.guest_id = v.owner_id AND NOT EXISTS (
                                        SELECT 1 FROM participants a WHERE a.room_id = p.room_id AND a.left_at IS NULL)))
                                ORDER BY v.purge_at LIMIT 50
                                """)
                        .query(String.class)
                        .list();
        for (String id : ids) {
            try {
                db.sql(
                                "UPDATE voice_uploads SET deleted = true, purge_at = least(purge_at, now()) WHERE sample_id = ?")
                        .param(id)
                        .update();
                purge(id);
            } catch (ApiException e) {
                db.sql(
                                "UPDATE voice_uploads SET purge_at = now() + interval '1 minute' WHERE sample_id = ?")
                        .param(id)
                        .update();
                log.warn("목소리 임시 파일 삭제 실패, 1분 뒤 재시도합니다.");
            }
        }
    }
}
