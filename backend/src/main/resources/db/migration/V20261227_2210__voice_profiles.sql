-- 특징값은 DB에 저장하지 않는다. 원본을 지운 뒤에도 모델 삭제를 재시도해야 한다.
CREATE TABLE voice_profiles (
    registration_id uuid PRIMARY KEY,
    sample_id text NOT NULL,
    delete_after timestamptz
);
-- 등록 전에는 삭제 예약을 먼저 남기고 미리 듣기가 성공한 한 건만 활성화한다.
CREATE UNIQUE INDEX voice_profiles_active ON voice_profiles(sample_id) WHERE delete_after IS NULL;
CREATE INDEX voice_profiles_due ON voice_profiles(delete_after) WHERE delete_after IS NOT NULL;
