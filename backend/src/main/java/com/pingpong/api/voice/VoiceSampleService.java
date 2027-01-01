package com.pingpong.api.voice;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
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
    private final AccountVoices accounts;
    private final QwenCloneClient model;
    private final VoiceProfiles profiles;
    private final VoiceTranscriber stt;
    private final RoomVoiceSync sync;
    private final RoomTokenService tokens;
    private final Optional<VoiceNotifications> notifications;

    private final TransactionTemplate transactions;
    private final ThreadPoolTaskScheduler cleanupScheduler = new ThreadPoolTaskScheduler();

    VoiceSampleService(
            JdbcClient db,
            VoiceStorage storage,
            AccountVoices accounts,
            TransactionTemplate transactions,
            QwenCloneClient model,
            VoiceProfiles profiles,
            VoiceTranscriber stt,
            RoomVoiceSync sync,
            RoomTokenService tokens,
            Optional<VoiceNotifications> notifications) {
        this.notifications = notifications;
        this.sync = sync;
        this.tokens = tokens;
        this.stt = stt;
        this.model = model;
        this.profiles = profiles;
        this.transactions = transactions;
        this.db = db;
        this.storage = storage;
        this.accounts = accounts;
    }

    private static String owner(CurrentUser user) {
        return user.type() == CurrentUser.Type.GUEST ? user.guestId() : user.userId();
    }

    boolean autoVoice(String user) {
        return db.sql(
                        "SELECT auto_voice_consent_at IS NOT NULL AND ai_processing_consent IS TRUE FROM users WHERE user_id=?")
                .param(user)
                .query(Boolean.class)
                .optional()
                .orElse(false);
    }

    void setAutoVoice(String user, boolean enabled) {
        transactions.executeWithoutResult(tx -> {
            if (db.sql(
                                    """
                                    UPDATE users SET auto_voice_consent_at=CASE WHEN ? THEN clock_timestamp() END
                                    WHERE user_id=? AND (NOT ? OR ai_processing_consent IS TRUE)
                                    """)
                            .params(enabled, user, enabled)
                            .update()
                    != 1) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
            if (!enabled)
                db.sql(
                                "UPDATE participants SET auto_voice_pending=false WHERE user_id=? AND left_at IS NULL AND auto_voice_pending")
                        .param(user)
                        .update();
        });
    }

    // 클라이언트가 보낸 동의 플래그만으로 입장 시 선택을 대신할 수 없다.
    void claimEntryConsent(RoomParticipant me) {
        int claimed =
                db.sql(
                                """
                                UPDATE participants p SET auto_voice_pending=false
                                WHERE room_id=? AND participant_id=? AND left_at IS NULL AND ai_processing_consent
                                  AND auto_voice_pending AND voice_sample_id IS NULL
                                  AND ((guest_id IS NOT NULL AND voice_sample_consent) OR EXISTS (
                                    SELECT FROM users u WHERE u.user_id=p.user_id AND u.ai_processing_consent
                                      AND u.auto_voice_consent_at IS NOT NULL))
                                """)
                        .params(me.roomId(), me.participantId())
                        .update();
        if (claimed != 1) throw new ApiException(ErrorCode.CONSENT_REQUIRED);
    }

    String accountSample(String user) {
        return accounts.find(user);
    }

    CreateVoiceSampleResponse create(CurrentUser user, CreateVoiceSampleRequest input) {
        return reserve(user, input, null);
    }

    CreateVoiceSampleResponse reserve(
            CurrentUser user, CreateVoiceSampleRequest input, String participant) {
        // 화면에서 동의한 계정과 실제 인증된 소유자가 같아야 한다.
        if (!java.util.Objects.equals(user.userId(), input.saveToAccountId()))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        if (input.saveToAccountId() != null && !"audio/wav".equals(input.contentType()))
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        String id = "vs_" + UUID.randomUUID();
        var result = storage.sign(id, input);
        transactions.executeWithoutResult(status -> {
            // 다른 요청의 등록이 끝난 뒤 새 스냅샷으로 개수를 센다. 잠금은 이 소유자에게만 적용한다.
            db.sql("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))")
                    .param("voice:" + user.type() + ":" + owner(user))
                    .query()
                    .singleRow();
            accounts.checkRegistration(user);
            int inserted =
                    db.sql(
                                    """
                                    INSERT INTO voice_uploads
                                        (sample_id, owner_type, owner_id, content_type, size_bytes, expires_at, purge_at, automatic_participant_id, account_consent_at)
                                    SELECT ?, ?, ?, ?, ?, ?, now() + interval '1 hour', ?, CASE WHEN ? THEN clock_timestamp() END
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
                                    participant,
                                    input.saveToAccountId() != null,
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
        if (upload.account() != null) {
            if (!upload.ready()) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
            return;
        }
        storage.verify(id, upload.size(), upload.type());
        // S3 응답을 기다리는 동안 철회되거나 만료됐을 수 있다.
        activeUpload(user, id);
    }

    record Upload(long size, String type, String account, boolean ready) {}

    private Upload activeUpload(CurrentUser user, String id) {
        return db.sql(
                        """
                        SELECT size_bytes, content_type, CASE WHEN account_consent_at IS NOT NULL THEN owner_id END,clone_ready FROM voice_uploads
                        WHERE sample_id = ? AND owner_type = ? AND owner_id = ? AND automatic_participant_id IS NULL AND voice_sample_available(voice_uploads)
                        """)
                .params(id, user.type().name(), owner(user))
                .query((rs, row) ->
                        new Upload(
                                rs.getLong(1), rs.getString(2), rs.getString(3), rs.getBoolean(4)))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.VOICE_SAMPLE_INVALID));
    }

    java.util.List<String> recognize(CurrentUser user, String id, java.util.List<Integer> lengths) {
        var upload = activeUpload(user, id);
        // encodeWav는 세 녹음 사이에 각각 250ms 무음을 넣는다.
        if (upload.account() != null
                || !upload.type().equals("audio/wav")
                || upload.size()
                        != 44 + 2 * (8000 + lengths.stream().mapToInt(Integer::intValue).sum()))
            throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
        if (db.sql(
                                "UPDATE voice_uploads SET recognition_attempts=recognition_attempts+1 WHERE sample_id=? AND voice_sample_available(voice_uploads) AND recognition_attempts<5")
                        .param(id)
                        .update()
                != 1) throw new ApiException(ErrorCode.TOO_MANY_REQUESTS);
        var wav = storage.reference(id, upload.size());
        var texts = new java.util.ArrayList<String>();
        int offset = 0;
        for (int length : lengths) {
            activeUpload(user, id);
            texts.add(stt.recognize(VoiceAudio.clip(wav, offset, length)));
            offset += length + 4000;
        }
        activeUpload(user, id);
        return texts;
    }

    byte[] preview(CurrentUser user, String id) {
        return prepare(id, () -> activeUpload(user, id), null);
    }

    private byte[] extractAndDelete(
            String id, Upload upload, boolean automatic, Supplier<Upload> active) {
        try {
            byte[] reference = storage.reference(id, upload.size());
            if (automatic) VoiceAudio.validateAutomatic(reference);
            active.get();
            return accounts.extract(reference);
        } finally {
            // 추출이 실패해도 원본을 남기지 않는다. 삭제 실패 시 등록은 중단하고 정리 작업이 재시도한다.
            storage.delete(id);
        }
    }

    // 자동 등록은 미리 듣기와 같은 검증을 거치되 결과를 돌려주지 않고 준비와 방 적용을 함께 커밋한다.
    byte[] prepare(String id, Supplier<Upload> active, Runnable activate) {
        var upload = active.get();
        if (!"audio/wav".equals(upload.type()))
            throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
        UUID attempt = UUID.randomUUID();
        var registration =
                db.sql(
                                """
                                UPDATE voice_uploads v SET clone_ready=(%s),preview_attempts = preview_attempts + 1, preview_request=?,preview_after=now()+interval '30 seconds'
                                WHERE sample_id=? AND voice_sample_available(v) AND (automatic_participant_id IS NULL OR NOT clone_ready) AND preview_attempts < 5 AND (preview_after IS NULL OR preview_after <= now()) RETURNING NOT clone_ready
                                """
                                        .formatted(profiles.readyCondition()))
                        .params(attempt, id)
                        .query(Boolean.class)
                        .optional()
                        .orElseThrow(() -> new ApiException(ErrorCode.TOO_MANY_REQUESTS));
        if (registration) notifications.ifPresent(n -> n.notifyOwners(id));
        // 방 등록은 사용자가 듣지 않으므로 화자 준비와 소리 확인만 짧게 한다.
        String prompt = activate == null ? "안녕하세요. 준비되면 함께 출발해요." : "안녕하세요.";
        byte[] wav;
        boolean registered = false;
        try {
            var current = profiles.active(id);
            boolean prepare = upload.account() == null && current.isEmpty() && profiles.enabled();
            byte[] vector;
            if (upload.account() != null) {
                vector =
                        upload.ready()
                                ? accounts.load(id, upload.account())
                                : extractAndDelete(id, upload, activate != null, active);
                active.get();
                wav = model.previewVector(vector, prompt);
            } else {
                vector = null;
                if (current.isPresent()) {
                    wav = model.previewProfile(current.get(), prompt);
                } else {
                    byte[] reference = storage.reference(id, upload.size());
                    if (activate != null) VoiceAudio.validateAutomatic(reference);
                    active.get();
                    if (prepare) {
                        profiles.prepare(id, attempt, reference);
                        registered = true;
                        active.get();
                        // WAV 등록만으로는 추출되지 않는다. 첫 합성으로 L40S의 화자 캐시를 준비한다.
                        wav = model.previewProfile(attempt, prompt);
                    } else {
                        wav = model.synthesize(reference, prompt, "ko");
                    }
                }
            }
            transactions.executeWithoutResult(tx -> {
                // 삭제와 만료가 먼저 반영됐다면 늦게 도착한 결과를 버린다.
                if (db.sql(
                                        """
                                        UPDATE voice_uploads SET ready_attempt=CASE WHEN clone_ready THEN ready_attempt ELSE preview_attempts END,clone_ready=true,preview_request=NULL,preview_attempts=0,preview_after=now()+interval '3 seconds',
                                            automatic_participant_id=CASE WHEN account_consent_at IS NULL THEN automatic_participant_id END,
                                            raw_cleanup_after=CASE WHEN account_consent_at IS NOT NULL AND NOT clone_ready THEN expires_at+interval '1 minute' ELSE raw_cleanup_after END
                                        WHERE sample_id=? AND voice_sample_available(voice_uploads) AND preview_request=? AND preview_after>clock_timestamp()
                                        """)
                                .params(id, attempt)
                                .update()
                        != 1) throw new ApiException(ErrorCode.VOICE_SAMPLE_INVALID);
                if (vector != null && !upload.ready()) accounts.save(id, upload.account(), vector);
                if (prepare) profiles.activate(attempt);
                if (activate != null) activate.run();
                if (vector != null)
                    activeUpload(
                            new CurrentUser(CurrentUser.Type.MEMBER, upload.account(), null), id);
            });
        } catch (RuntimeException ex) {
            if (registered) profiles.remove(attempt);
            int updated =
                    db.sql(
                                    "UPDATE voice_uploads SET preview_after=NULL,preview_request=NULL,deleted=deleted OR (account_consent_at IS NOT NULL AND NOT clone_ready),purge_at=CASE WHEN account_consent_at IS NOT NULL AND NOT clone_ready THEN now() ELSE purge_at END WHERE sample_id=? AND preview_request=?")
                            .params(id, attempt)
                            .update();
            if (updated == 1 && registration) notifications.ifPresent(n -> n.notifyOwners(id));
            throw ex;
        }
        if (registration) notifications.ifPresent(n -> n.notifyOwners(id));
        return wav;
    }

    RoomVoiceController.Status status(RoomParticipant me) {
        return db.sql(
                        """
                        SELECT p.voice_sample_id,p.voice_clone_on,
                          CASE WHEN p.voice_sample_id IS NULL THEN 'none'
                               WHEN v.sample_id IS NULL OR NOT voice_sample_available(v) OR NOT p.voice_sample_consent OR NOT p.ai_processing_consent THEN 'failed'
                               WHEN %s THEN 'ready'
                               WHEN v.preview_attempts>0 AND (v.preview_request IS NULL OR v.preview_after<=now()) THEN 'failed' ELSE 'collecting' END,p.voice_sample_consent,p.ai_processing_consent,p.transcript_consent,
                          v.automatic_participant_id=p.participant_id, p.auto_voice_pending
                        FROM participants p LEFT JOIN voice_uploads v ON p.voice_sample_id=v.sample_id
                          AND ((v.owner_type='GUEST' AND v.owner_id=p.guest_id) OR (v.owner_type='MEMBER' AND v.owner_id=p.user_id))
                        WHERE p.room_id=? AND p.participant_id=? AND p.left_at IS NULL
                        """
                                .formatted(profiles.readyCondition()))
                .params(me.roomId(), me.participantId())
                .query((rs, n) ->
                        new RoomVoiceController.Status(
                                rs.getString(1),
                                rs.getBoolean(2) && rs.getString(3).equals("ready"),
                                rs.getString(3),
                                rs.getBoolean(4),
                                rs.getBoolean(5),
                                rs.getBoolean(6),
                                rs.getBoolean(7),
                                rs.getBoolean(8)))
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
    }

    RoomVoiceController.Status select(
            RoomParticipant me, RoomVoiceController.Selection choice, String token) {
        return select(me, choice, token, false);
    }

    RoomVoiceController.Status select(
            RoomParticipant me,
            RoomVoiceController.Selection choice,
            String token,
            boolean fromEntry) {
        var result =
                transactions.execute(tx -> {
                    if (choice.voiceCloneOn()) {
                        if (choice.voiceSampleId() == null)
                            throw new ApiException(ErrorCode.INVALID_REQUEST);
                        // 삭제와 같은 순서로 샘플을 먼저 잠근다. 소유권과 동의는 참여자 갱신 시 다시 확인한다.
                        var found =
                                db.sql(
                                                """
                                                SELECT sample_id FROM voice_uploads v WHERE sample_id=? AND NOT deleted AND automatic_participant_id IS NULL
                                                    AND %s AND voice_sample_available(v) FOR NO KEY UPDATE
                                                """
                                                        .formatted(profiles.readyCondition()))
                                        .param(choice.voiceSampleId())
                                        .query(String.class)
                                        .optional();
                        if (found.isEmpty())
                            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
                        // 철회 트리거가 샘플 외래 키를 확인할 수 있도록 샘플에는 NO KEY UPDATE만 사용한다.
                        if (fromEntry) claimEntryConsent(me);
                        boolean consented =
                                db.sql(
                                                """
                                                SELECT p.voice_sample_consent AND NOT EXISTS(
                                                   SELECT FROM voice_uploads v WHERE v.sample_id=p.voice_sample_id
                                                      AND v.automatic_participant_id IS NOT NULL)
                                                FROM participants p WHERE p.room_id=? AND p.participant_id=?
                                                   AND p.left_at IS NULL FOR UPDATE
                                                """)
                                        .params(me.roomId(), me.participantId())
                                        .query(Boolean.class)
                                        .optional()
                                        .orElseThrow(() ->
                                                new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
                        requireCurrent(me, token);
                        if (!consented && !Boolean.TRUE.equals(choice.grantVoiceConsent()))
                            throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
                        // 참여자 잠금을 기다리는 동안 철회가 커밋됐을 수 있다.
                        int count =
                                db.sql(
                                                """
                                                UPDATE participants p SET voice_sample_id=v.sample_id,voice_clone_on=true,voice_sample_consent=true
                                                FROM voice_uploads v WHERE v.sample_id=? AND p.room_id=? AND p.participant_id=?
                                                AND p.left_at IS NULL AND p.ai_processing_consent AND voice_sample_available(v)
                                                AND ((v.owner_type='GUEST' AND v.owner_id=p.guest_id) OR (v.owner_type='MEMBER' AND v.owner_id=p.user_id))
                                                """)
                                        .params(
                                                choice.voiceSampleId(),
                                                me.roomId(),
                                                me.participantId())
                                        .update();
                        if (count != 1) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
                        if (!consented) recordConsent(me.participantId(), true);
                    } else {
                        // ID 없는 기존 요청은 현재 목소리를 끈다. ID가 있으면 다른 탭에서 교체한 목소리를 보호한다.
                        boolean cancelled =
                                db.sql(
                                                """
                                                WITH current AS (
                                                    SELECT p.participant_id,EXISTS (
                                                        SELECT FROM voice_uploads v WHERE v.sample_id=p.voice_sample_id
                                                        AND v.automatic_participant_id=p.participant_id
                                                    ) AS automatic
                                                    FROM participants p
                                                    WHERE p.room_id=? AND p.participant_id=? AND p.left_at IS NULL
                                                      AND (CAST(? AS text) IS NULL OR p.voice_sample_id=?)
                                                    FOR UPDATE
                                                )
                                                UPDATE participants p SET voice_clone_on=false,auto_voice_pending=false,
                                                    voice_sample_id=CASE WHEN c.automatic THEN NULL ELSE p.voice_sample_id END
                                                FROM current c WHERE p.participant_id=c.participant_id
                                                RETURNING c.automatic
                                                """)
                                        .params(
                                                me.roomId(),
                                                me.participantId(),
                                                choice.voiceSampleId(),
                                                choice.voiceSampleId())
                                        .query(Boolean.class)
                                        .optional()
                                        .orElse(false);
                        requireCurrent(me, token);
                        if (cancelled) recordConsent(me.participantId(), false);
                    }
                    return status(me);
                });
        sync.send(me.participantId());
        if (choice.voiceCloneOn())
            notifications.ifPresent(n -> n.notifyOwners(choice.voiceSampleId()));
        return result;
    }

    // 복귀가 인증 필터를 통과한 요청보다 먼저 완료될 수 있어 참여자 행 잠금 뒤에 확인한다.
    void requireCurrent(RoomParticipant me, String token) {
        if (tokens.find(token).filter(me::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
    }

    // PP-13의 동의 이력과 보관 기한을 따른다. 같은 트랜잭션에서 현재 값을 기록해 다른 동의를 덮어쓰지 않는다.
    void recordConsent(String participant, boolean grant) {
        if (!db.sql("SELECT to_regclass('consent_history') IS NOT NULL")
                .query(Boolean.class)
                .single()) {
            // 이력이 아직 배포되지 않은 환경에서도 삭제는 막지 않는다.
            if (grant) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
            return;
        }
        db.sql(
                        """
                        INSERT INTO consent_history(event_id,actor_id,room_id,action,ai_processing,voice_sample,transcript,expires_at)
                        SELECT ?,participant_id,room_id,'ROOM_UPDATE',ai_processing_consent,voice_sample_consent,transcript_consent,
                          clock_timestamp()+CASE WHEN guest_id IS NOT NULL THEN interval '24 hours' ELSE interval '30 days' END
                        FROM participants WHERE participant_id=?
                        """)
                .params(UUID.randomUUID(), participant)
                .update();
    }

    void requireActive(VoiceCloneController.Speaker speaker) {
        if (!db.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM participants WHERE room_id=? AND participant_id=?
                        AND ai_processing_consent AND left_at IS NULL)
                        """)
                .params(speaker.roomId(), speaker.participantId())
                .query(Boolean.class)
                .single()) throw new ApiException(ErrorCode.FORBIDDEN);
    }

    long requireReady(VoiceCloneController.Speaker speaker) {
        // 음성 조각마다 호출되므로 재실과 샘플 권한을 한 번에 같은 시점의 값으로 확인한다.
        return db.sql(
                        """
                        SELECT v.size_bytes FROM participants p
                        LEFT JOIN voice_uploads v ON p.voice_sample_id=v.sample_id AND v.sample_id=?
                          AND p.voice_clone_on AND p.voice_sample_consent
                          AND (v.automatic_participant_id IS NULL OR v.automatic_participant_id=p.participant_id)
                          AND %s AND voice_sample_available(v)
                          AND ((v.owner_type='GUEST' AND v.owner_id=p.guest_id)
                            OR (v.owner_type='MEMBER' AND v.owner_id=p.user_id))
                        WHERE p.room_id=? AND p.participant_id=? AND p.left_at IS NULL AND p.ai_processing_consent
                        """
                                .formatted(profiles.readyCondition()))
                .params(speaker.voiceSampleId(), speaker.roomId(), speaker.participantId())
                .query((rs, n) -> {
                    var size = rs.getObject(1, Long.class);
                    if (size == null) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
                    return size;
                })
                .optional()
                .orElseThrow(() -> new ApiException(ErrorCode.FORBIDDEN));
    }

    java.util.Map<String, String> reference(VoiceCloneController.Speaker speaker) {
        if (speaker.voiceSampleId() == null) throw new ApiException(ErrorCode.INVALID_REQUEST);
        requireReady(speaker);
        var account =
                db.sql(
                                "SELECT owner_id FROM voice_uploads WHERE sample_id=? AND account_consent_at IS NOT NULL")
                        .param(speaker.voiceSampleId())
                        .query(String.class)
                        .optional();
        if (account.isPresent()) {
            byte[] vector = accounts.load(speaker.voiceSampleId(), account.get());
            requireReady(speaker);
            return java.util.Map.of(
                    "x_vector_f32le", java.util.Base64.getEncoder().encodeToString(vector));
        }
        var profile = profiles.active(speaker.voiceSampleId());
        if (profile.isPresent()) {
            requireReady(speaker);
            return java.util.Map.of("voice", VoiceProfileClient.name(profile.get()));
        }
        // 등록형으로 전환한 뒤에는 구버전 샘플의 원음을 모델에 다시 보내지 않는다.
        if (profiles.enabled()) throw new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
        var url = storage.referenceUrl(speaker.voiceSampleId());
        requireReady(speaker);
        return java.util.Map.of("ref_audio", url);
    }

    void checkAvailable(CurrentUser user, String id) {
        activeUpload(user, id);
    }

    void delete(CurrentUser user, String id) {
        // 먼저 사용을 차단한다. 이미 발급한 주소의 만료 후에도 한 번 더 지운다.
        revoke(id, user);
    }

    private static final String DUE =
            "((v.deleted AND v.purge_at<=now()) OR (NOT v.deleted AND NOT voice_sample_available(v)))";

    private void revoke(String id, CurrentUser user) {
        record Revoked(java.util.Set<String> participants, java.util.List<UUID> profiles) {}
        var revoked =
                transactions.execute(tx -> {
                    var lock =
                            db.sql(
                                            "SELECT sample_id FROM voice_uploads WHERE sample_id=? FOR NO KEY UPDATE")
                                    .param(id)
                                    .query(String.class)
                                    .optional();
                    if (user == null) {
                        // 후보를 읽은 뒤 입장할 수 있으므로 행 잠금을 얻은 다음 새 스냅샷으로 확인한다.
                        if (lock.isEmpty()
                                || db.sql(
                                                "SELECT sample_id FROM voice_uploads v WHERE v.sample_id=? AND "
                                                        + DUE)
                                        .param(id)
                                        .query(String.class)
                                        .optional()
                                        .isEmpty()) return null;
                    } else if (lock.isEmpty()
                            || db.sql(
                                            "SELECT sample_id FROM voice_uploads WHERE sample_id=? AND owner_type=? AND owner_id=? AND automatic_participant_id IS NULL")
                                    .params(id, user.type().name(), owner(user))
                                    .query(String.class)
                                    .optional()
                                    .isEmpty()) {
                        throw new ApiException(ErrorCode.NOT_FOUND);
                    }
                    db.sql(
                                    "UPDATE voice_uploads SET deleted=true,clone_ready=false,purge_at=least(purge_at,now()) WHERE sample_id=?")
                            .param(id)
                            .update();
                    db.sql("DELETE FROM account_voices WHERE sample_id=?").param(id).update();
                    var ids =
                            db.sql(
                                            """
                                            UPDATE participants SET voice_clone_on=false,voice_sample_id=NULL,
                                              voice_sample_consent=CASE WHEN ? THEN false ELSE voice_sample_consent END
                                            WHERE voice_sample_id=? RETURNING participant_id
                                            """)
                                    .params(user != null, id)
                                    .query(String.class)
                                    .list();
                    // 자동 정리와 PP-13이 이미 기록한 동의 철회를 직접 삭제로 기록하지 않는다.
                    if (user != null) for (var participant : ids) recordConsent(participant, false);
                    // 다른 샘플로 바뀐 이전 방에도 삭제를 알린다. 현재 설정은 새 샘플 그대로 둔다.
                    var linked =
                            db.sql(
                                            """
                                            DELETE FROM voice_sample_rooms g USING participants p
                                            WHERE g.sample_id=? AND g.participant_id=p.participant_id AND g.room_id=p.room_id
                                            RETURNING g.participant_id
                                            """)
                                    .param(id)
                                    .query(String.class)
                                    .list();
                    var affected = new java.util.LinkedHashSet<>(ids);
                    affected.addAll(linked);
                    for (var participant : affected)
                        db.sql(
                                        """
                                        INSERT INTO voice_room_updates(participant_id,deleted_sample_id) VALUES(?,?) ON CONFLICT DO NOTHING
                                        """)
                                .params(participant, id)
                                .update();
                    return new Revoked(affected, profiles.revoke(id));
                });
        if (revoked == null) return;
        revoked.participants().forEach(sync::send);
        revoked.profiles().forEach(profiles::remove);
        purge(id);
    }

    private void purge(String id) {
        storage.delete(id);
        db.sql(
                        "DELETE FROM voice_uploads WHERE sample_id = ? AND expires_at < now() - interval '1 minute'")
                .param(id)
                .update();
        db.sql(
                        "UPDATE voice_uploads SET deleted = true, clone_ready = false, purge_at = expires_at + interval '1 minute' WHERE sample_id = ?")
                .param(id)
                .update();
    }

    // S3 지연으로 동의 변경 등 다른 주기 작업이 밀리지 않게 한다.
    @PostConstruct
    void startCleanup() {
        cleanupScheduler.setThreadNamePrefix("voice-cleanup-");
        cleanupScheduler.setPoolSize(3);
        cleanupScheduler.initialize();
        cleanupScheduler.scheduleWithFixedDelay(sync::retry, Duration.ofSeconds(3));
        cleanupScheduler.scheduleWithFixedDelay(profiles::cleanUp, Duration.ofSeconds(30));
        cleanupScheduler.scheduleWithFixedDelay(this::cleanUp, Duration.ofSeconds(30));
    }

    @PreDestroy
    void stopCleanup() {
        cleanupScheduler.shutdown();
    }

    void cleanUp() {
        // 서명 URL을 원본 삭제 직후 재사용하더라도 만료 후 파일만 한 번 더 제거한다.
        for (String id :
                db.sql(
                                "SELECT sample_id FROM voice_uploads WHERE raw_cleanup_after<=now() ORDER BY raw_cleanup_after LIMIT 50")
                        .query(String.class)
                        .list()) {
            try {
                storage.delete(id);
                db.sql("UPDATE voice_uploads SET raw_cleanup_after=NULL WHERE sample_id=?")
                        .param(id)
                        .update();
            } catch (ApiException ex) {
                db.sql(
                                "UPDATE voice_uploads SET raw_cleanup_after=now()+interval '1 minute' WHERE sample_id=?")
                        .param(id)
                        .update();
                log.warn("계정 목소리 원본 삭제를 재시도합니다.");
            }
        }
        var ids =
                db.sql(
                                "SELECT sample_id FROM voice_uploads v WHERE "
                                        + DUE
                                        + " ORDER BY purge_at LIMIT 50")
                        .query(String.class)
                        .list();
        for (String id : ids) {
            try {
                revoke(id, null);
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
