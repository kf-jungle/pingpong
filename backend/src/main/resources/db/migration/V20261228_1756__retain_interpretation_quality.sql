-- 임시방을 삭제해도 성능 분석용 지표와 당시 방 ID는 보존한다.
-- PP-25가 나중에 적용되면 처음부터 방 외래 키 없이 지표 테이블을 생성해야 한다.
ALTER TABLE IF EXISTS interpretation_quality
    DROP CONSTRAINT IF EXISTS interpretation_quality_room_id_fkey;
