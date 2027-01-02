-- 기존 임시 녹음에는 장기 보관 동의가 없다. 새 등록만 계정에 연결한다.
ALTER TABLE voice_uploads ADD COLUMN account_consent_at timestamptz,
    ADD COLUMN raw_cleanup_after timestamptz,
    ADD CHECK (account_consent_at IS NULL OR owner_type='MEMBER');
CREATE INDEX voice_raw_cleanup ON voice_uploads(raw_cleanup_after) WHERE raw_cleanup_after IS NOT NULL;

CREATE TABLE account_voices (
    user_id text PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    sample_id text UNIQUE NOT NULL REFERENCES voice_uploads(sample_id) ON DELETE CASCADE,
    encoder text NOT NULL,
    encrypted_vector bytea NOT NULL CHECK (octet_length(encrypted_vector)=8220)
);

-- 방에서 동의를 철회하면 다음 정리 주기를 기다리지 않고 특징도 함께 지운다.
CREATE FUNCTION erase_revoked_voice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM account_voices WHERE sample_id=NEW.sample_id;
    RETURN NEW;
END;
$$;
CREATE TRIGGER erase_revoked_voice AFTER INSERT ON voice_revocations
    FOR EACH ROW EXECUTE FUNCTION erase_revoked_voice();

ALTER FUNCTION voice_sample_available(voice_uploads) RENAME TO temporary_voice_available;
CREATE FUNCTION voice_sample_available(v voice_uploads) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT CASE
      WHEN v.account_consent_at IS NULL THEN temporary_voice_available(v)
      WHEN NOT v.clone_ready THEN v.expires_at > now() AND temporary_voice_available(v)
      ELSE NOT v.deleted AND NOT EXISTS (SELECT FROM voice_revocations WHERE sample_id=v.sample_id)
        AND EXISTS (SELECT FROM account_voices WHERE sample_id=v.sample_id AND user_id=v.owner_id)
    END
$$;

-- 방 밖에서 계정의 AI 처리를 철회해도 완료된 특징과 처리 중인 요청을 함께 무효화한다.
CREATE FUNCTION revoke_account_voices() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO voice_revocations(sample_id)
        SELECT sample_id FROM voice_uploads WHERE owner_type='MEMBER' AND owner_id=OLD.user_id
            AND account_consent_at IS NOT NULL AND NOT deleted
        ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;
CREATE TRIGGER revoke_account_voices AFTER UPDATE OF ai_processing_consent ON users
    FOR EACH ROW WHEN (OLD.ai_processing_consent IS TRUE AND NEW.ai_processing_consent IS NOT TRUE)
    EXECUTE FUNCTION revoke_account_voices();
