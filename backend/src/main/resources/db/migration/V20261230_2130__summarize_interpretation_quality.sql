-- 어떤 말이 느렸는지 비교할 값이다. 이전 워커가 보낸 기록에는 없어 비어 있을 수 있다.
ALTER TABLE interpretation_quality
    ADD COLUMN audio_ms integer CHECK (audio_ms >= 0),
    ADD COLUMN voice text CHECK (voice IN ('clone', 'default'));

-- 발화별 보기. 시간은 모두 워커가 소리를 내보낸 때까지이며 청자 기기까지의 전송과 재생은 빠져 있다.
CREATE VIEW interpretation_quality_detail AS
WITH stages AS (
    SELECT q.*,
        round(extract(epoch FROM endpoint_detected_at - speech_ended_at) * 1000)::integer AS endpoint_ms,
        -- shortcut: 20초를 넘겨 중간에 끊은 말은 말끝이 아니라서 판정 시간이 0에 가깝다. 100ms 미만이면
        -- 지연 계산에서 뺀다. 말끝 판단이 100ms보다 빨라지면 끊은 말을 따로 표시해야 한다.
        result = 'interpreted' AND total_ms IS NOT NULL
            AND endpoint_detected_at - speech_ended_at >= interval '100 milliseconds' AS measured
    FROM interpretation_quality q
), waits AS (
    SELECT stages.*,
        -- 번역까지 끝났지만 앞 음성이 끝나기를 기다린 시간
        CASE WHEN measured THEN greatest(total_ms - endpoint_ms - coalesce(stt_ms, 0)
            - coalesce(translation_ms, 0) - coalesce(tts_ms, 0), 0) END AS wait_ms,
        row_number() OVER (PARTITION BY room_id, source_lang, target_lang, measured
            ORDER BY total_ms, event_id) AS speed_rank,
        count(*) OVER (PARTITION BY room_id, source_lang, target_lang, measured) AS speed_count
    FROM stages
)
SELECT event_id, room_id, utterance_id, source_lang, target_lang, speech_ended_at, result, failed_stage,
    voice, audio_ms, total_ms, endpoint_ms, stt_ms, translation_ms, tts_ms, wait_ms, measured,
    CASE WHEN measured THEN
        CASE greatest(endpoint_ms, stt_ms, translation_ms, tts_ms, wait_ms)
            WHEN endpoint_ms THEN 'endpoint'
            WHEN stt_ms THEN 'stt'
            WHEN translation_ms THEN 'translation'
            WHEN tts_ms THEN 'tts'
            ELSE 'wait'
        END
    END AS longest_stage,
    -- 방과 통역 방향마다 가장 느린 10%와 가장 빠른 10%. 적어도 하나씩 고르고, 하나뿐이면 비교하지 않는다.
    CASE WHEN measured AND speed_count > 1 THEN
        CASE
            WHEN speed_rank > speed_count - ceil(speed_count * 0.1) THEN 'slow'
            WHEN speed_rank <= ceil(speed_count * 0.1) THEN 'fast'
        END
    END AS speed
FROM waits;

-- 방과 통역 방향마다 한 줄. 저장하지 않고 조회할 때 계산하므로 늦게 도착한 기록도 들어간다.
CREATE VIEW interpretation_quality_summary AS
SELECT room_id, source_lang, target_lang,
    min(speech_ended_at) AS first_speech_at,
    max(speech_ended_at) AS last_speech_at,
    count(*) FILTER (WHERE measured) AS measured_count,
    round(avg(total_ms) FILTER (WHERE measured))::integer AS avg_ms,
    percentile_disc(0.5) WITHIN GROUP (ORDER BY total_ms) FILTER (WHERE measured) AS p50_ms,
    percentile_disc(0.95) WITHIN GROUP (ORDER BY total_ms) FILTER (WHERE measured) AS p95_ms,
    min(total_ms) FILTER (WHERE measured) AS min_ms,
    max(total_ms) FILTER (WHERE measured) AS max_ms,
    round(avg(endpoint_ms) FILTER (WHERE measured))::integer AS avg_endpoint_ms,
    round(avg(stt_ms) FILTER (WHERE measured))::integer AS avg_stt_ms,
    round(avg(translation_ms) FILTER (WHERE measured))::integer AS avg_translation_ms,
    round(avg(tts_ms) FILTER (WHERE measured))::integer AS avg_tts_ms,
    round(avg(wait_ms) FILTER (WHERE measured))::integer AS avg_wait_ms,
    -- 느린 말에서 가장 오래 걸린 단계 중 가장 잦은 것
    mode() WITHIN GROUP (ORDER BY longest_stage) FILTER (WHERE speed = 'slow') AS slow_stage,
    count(*) FILTER (WHERE result = 'interpreted') AS interpreted,
    count(*) FILTER (WHERE result = 'original') AS original,
    count(*) FILTER (WHERE result = 'live') AS live,
    count(*) FILTER (WHERE result = 'skipped') AS skipped,
    count(*) FILTER (WHERE failed_stage = 'stt') AS stt_failed,
    count(*) FILTER (WHERE failed_stage = 'translation') AS translation_failed,
    count(*) FILTER (WHERE failed_stage = 'tts') AS tts_failed
FROM interpretation_quality_detail
GROUP BY room_id, source_lang, target_lang;
