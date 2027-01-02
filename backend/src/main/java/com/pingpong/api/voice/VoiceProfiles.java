package com.pingpong.api.voice;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
class VoiceProfiles {
    private final JdbcClient db;
    private final VoiceProfileClient client;

    VoiceProfiles(JdbcClient db, VoiceProfileClient client) {
        this.db = db;
        this.client = client;
    }

    boolean enabled() {
        return client.enabled();
    }

    // v는 voice_uploads다. 등록 모드 전환 전의 미리 듣기 성공만으로는 등록명을 발급할 수 없다.
    String readyCondition() {
        return enabled()
                ? "v.clone_ready AND (v.account_consent_at IS NOT NULL OR EXISTS (SELECT FROM voice_profiles vp WHERE vp.sample_id=v.sample_id AND vp.delete_after IS NULL))"
                : "v.clone_ready";
    }

    Optional<UUID> active(String id) {
        return db.sql(
                        "SELECT registration_id FROM voice_profiles WHERE sample_id=? AND delete_after IS NULL")
                .param(id)
                .query(UUID.class)
                .optional();
    }

    void prepare(String id, UUID attempt, byte[] wav) {
        // 요청이 시간 초과되거나 A가 중단돼도 늦게 등록된 음성을 삭제한다.
        if (db.sql(
                                """
                                INSERT INTO voice_profiles(registration_id,sample_id,delete_after)
                                SELECT ?,sample_id,now()+interval '2 minutes' FROM voice_uploads
                                WHERE sample_id=? AND preview_request=? AND voice_sample_available(voice_uploads)
                                """)
                        .params(attempt, id, attempt)
                        .update()
                != 1) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
        client.register(attempt, wav);
    }

    // 샘플의 준비 상태 갱신과 동일한 트랜잭션에서만 호출한다.
    void activate(UUID attempt) {
        if (db.sql(
                                "UPDATE voice_profiles SET delete_after=NULL WHERE registration_id=? AND delete_after>clock_timestamp()")
                        .param(attempt)
                        .update()
                != 1) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
    }

    List<UUID> revoke(String id) {
        return db.sql(
                        "UPDATE voice_profiles SET delete_after=now() WHERE sample_id=? AND delete_after IS NULL RETURNING registration_id")
                .param(id)
                .query(UUID.class)
                .list();
    }

    void remove(UUID id) {
        try {
            client.delete(id);
            db.sql(
                            "DELETE FROM voice_profiles WHERE registration_id=? AND delete_after IS NOT NULL")
                    .param(id)
                    .update();
        } catch (ApiException ex) {
            db.sql(
                            "UPDATE voice_profiles SET delete_after=now()+interval '1 minute' WHERE registration_id=? AND delete_after IS NOT NULL")
                    .param(id)
                    .update();
            LoggerFactory.getLogger(VoiceProfiles.class).warn("등록 음성 삭제를 1분 뒤 재시도합니다.");
        }
    }

    void cleanUp() {
        db.sql(
                        "SELECT registration_id FROM voice_profiles WHERE delete_after<=now() ORDER BY delete_after LIMIT 50")
                .query(UUID.class)
                .list()
                .forEach(this::remove);
    }
}
