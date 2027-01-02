package com.pingpong.api.voice;

import com.pingpong.api.auth.CurrentUser;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
final class AccountVoices {
    private static final SecureRandom random = new SecureRandom();
    private final JdbcClient db;
    private final String key;
    private final VoiceEmbeddingClient encoder;

    AccountVoices(
            JdbcClient db,
            @Value("${VOICE_EMBEDDING_KEY:}") String key,
            VoiceEmbeddingClient encoder) {
        this.db = db;
        this.key = key;
        this.encoder = encoder;
    }

    String find(String user) {
        return db.sql(
                        """
                        SELECT a.sample_id FROM account_voices a JOIN voice_uploads v USING(sample_id)
                        WHERE a.user_id=? AND v.owner_id=a.user_id AND v.clone_ready AND voice_sample_available(v)
                        """)
                .param(user)
                .query(String.class)
                .optional()
                .orElse(null);
    }

    void checkRegistration(CurrentUser user) {
        if (user.type() == CurrentUser.Type.GUEST) return;
        if (!db.sql("SELECT ai_processing_consent IS TRUE FROM users WHERE user_id=? FOR SHARE")
                .param(user.userId())
                .query(Boolean.class)
                .optional()
                .orElse(false)) throw unavailable();
        encoder.requireConfigured();
        secret();
        if (find(user.userId()) != null) throw unavailable();
    }

    byte[] extract(byte[] wav) {
        return encoder.extract(wav);
    }

    byte[] load(String id, String user) {
        var encrypted =
                db.sql(
                                "SELECT encrypted_vector FROM account_voices WHERE sample_id=? AND user_id=? AND encoder=?")
                        .params(id, user, VoiceEmbeddingClient.ENCODER)
                        .query(byte[].class)
                        .optional()
                        .orElseThrow(AccountVoices::unavailable);
        return crypt(id, user, encrypted, false);
    }

    void save(String id, String user, byte[] vector) {
        // 철회가 먼저 끝났거나 계정이 사라졌으면 늦은 추출 결과를 버린다.
        if (!db.sql("SELECT ai_processing_consent IS TRUE FROM users WHERE user_id=? FOR SHARE")
                .param(user)
                .query(Boolean.class)
                .optional()
                .orElse(false)) throw unavailable();
        int count =
                db.sql(
                                """
                                INSERT INTO account_voices(sample_id,user_id,encoder,encrypted_vector)
                                VALUES(?,?,?,?) ON CONFLICT DO NOTHING
                                """)
                        .params(
                                id,
                                user,
                                VoiceEmbeddingClient.ENCODER,
                                crypt(id, user, vector, true))
                        .update();
        if (count != 1) throw unavailable();
    }

    private SecretKeySpec secret() {
        try {
            byte[] raw = Base64.getDecoder().decode(key);
            if (raw.length != 32) throw unavailable();
            return new SecretKeySpec(raw, "AES");
        } catch (IllegalArgumentException ex) {
            throw unavailable();
        }
    }

    // 12바이트 무작위 IV + 암호문 + 인증 태그. 계정·샘플·인코더가 바뀌면 복호화할 수 없다.
    private byte[] crypt(String id, String user, byte[] input, boolean encrypt) {
        try {
            var cipher = Cipher.getInstance("AES/GCM/NoPadding");
            byte[] nonce = new byte[12];
            if (encrypt) random.nextBytes(nonce);
            else System.arraycopy(input, 0, nonce, 0, 12);
            cipher.init(
                    encrypt ? Cipher.ENCRYPT_MODE : Cipher.DECRYPT_MODE,
                    secret(),
                    new GCMParameterSpec(128, nonce));
            cipher.updateAAD(
                    (VoiceEmbeddingClient.ENCODER + "|" + id + "|" + user)
                            .getBytes(StandardCharsets.UTF_8));
            if (!encrypt) return cipher.doFinal(input, 12, input.length - 12);
            byte[] result = java.util.Arrays.copyOf(nonce, 12 + cipher.getOutputSize(input.length));
            cipher.doFinal(input, 0, input.length, result, 12);
            return result;
        } catch (GeneralSecurityException ex) {
            throw unavailable();
        }
    }

    private static ApiException unavailable() {
        return new ApiException(ErrorCode.VOICE_CLONE_UNAVAILABLE);
    }
}
