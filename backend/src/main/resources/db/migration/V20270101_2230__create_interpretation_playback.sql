-- 통역음 하나를 청자 한 명에게 들려줄 때마다 한 줄이다. 시간은 모두 워커가 추정한 말끝을 0으로 둔 밀리초다.
-- 음성, 인식한 글, 번역문과 말한 사람은 받지 않는다. listener_ref 는 통화마다 새로 만드는 임의 값이라 참여자를 알 수 없다.
-- 임시방을 삭제해도 성능 분석용 지표는 남겨야 하므로 방을 외래 키로 참조하지 않는다.
CREATE TABLE interpretation_playback (
    event_id text PRIMARY KEY,
    room_id text NOT NULL,
    utterance_id text NOT NULL,
    listener_ref text NOT NULL,
    source_lang text NOT NULL CHECK (source_lang IN ('ko', 'en', 'ja', 'zh')),
    target_lang text NOT NULL CHECK (target_lang IN ('ko', 'en', 'ja', 'zh')),
    occurred_at timestamptz NOT NULL,
    status text NOT NULL CHECK (status IN ('played', 'not_played', 'unmatched', 'unreported')),
    reason text CHECK (reason IN ('unsupported', 'timeout', 'disconnected', 'closed', 'error',
        'blocked', 'muted', 'silent', 'send_failed')),
    -- 화자 기기의 말끝은 워커에 닿기 전이라 보통 음수다.
    device_speech_end_ms integer,
    endpoint_ms integer NOT NULL CHECK (endpoint_ms >= 0),
    output_ms integer NOT NULL CHECK (output_ms >= 0),
    first_sound_ms integer,
    -- 끝까지 들린 때. 도중에 멈췄거나 끝을 가릴 수 없으면 비어 있다.
    last_sound_ms integer,
    clock_error_ms integer CHECK (clock_error_ms >= 0),
    forced_end boolean NOT NULL,
    hidden boolean,
    client text,
    web_version text,
    worker_version text
);
-- 방별 조회와, 아래 뷰에서 재생 기록이 없는 발화를 찾을 때 함께 쓴다.
CREATE INDEX interpretation_playback_room_idx
    ON interpretation_playback (room_id, utterance_id, target_lang);

-- 발화와 청자별 보기. 한 줄은 category 하나에만 들어간다.
CREATE VIEW interpretation_playback_detail AS
WITH categorized AS (
    SELECT p.*,
        -- 위에서부터 먼저 맞는 하나를 고른다. 순서를 바꾸면 같은 기록이 다른 건수로 세어진다.
        CASE
            -- 워커가 중간에 끊은 말은 말끝이 없어 지연을 말할 수 없다.
            WHEN forced_end THEN 'forced_end'
            WHEN status = 'unreported' THEN 'unreported'
            WHEN status = 'not_played' THEN 'not_played'
            WHEN status = 'unmatched' THEN 'unmatched'
            -- shortcut: 50ms 는 재 보지 않은 임시값이다. 실제 두 기기의 왕복 시간을 잰 뒤 정한다.
            WHEN first_sound_ms IS NULL OR clock_error_ms IS NULL OR clock_error_ms > 50 THEN 'clock_unsynced'
            WHEN device_speech_end_ms IS NULL THEN 'speech_end_unknown'
            ELSE 'measured'
        END AS category
    FROM interpretation_playback p
)
SELECT event_id, room_id, utterance_id, listener_ref, source_lang, target_lang, occurred_at, status, reason,
    device_speech_end_ms, endpoint_ms, output_ms, first_sound_ms, last_sound_ms, clock_error_ms, forced_end, hidden,
    client, web_version, worker_version, category,
    -- 재지 못한 말을 0으로 채우면 빠르게 들린 것처럼 보이므로 비워 둔다.
    CASE WHEN category = 'measured' THEN first_sound_ms - device_speech_end_ms END AS delay_ms,
    CASE WHEN category = 'measured' THEN last_sound_ms - device_speech_end_ms END AS completed_ms
FROM categorized
UNION ALL
-- 워커가 갑자기 꺼지면 재생 기록이 남지 않는다. 통역음을 내보냈는데 재생 기록이 한 줄도 없는 발화를 미보고로 센다.
-- 청자가 몇 명이었는지 알 수 없어 발화마다 1건이다. 재생 기록은 통역음이 끝난 뒤에 오므로 1분이 지난 말만 센다.
SELECT NULL, q.room_id, q.utterance_id, NULL, q.source_lang, q.target_lang,
    q.speech_ended_at + q.total_ms * interval '1 millisecond', 'unreported', 'no_record',
    NULL, NULL, q.total_ms, NULL, NULL, NULL, NULL, NULL,
    NULL, NULL, NULL, 'unreported', NULL, NULL
FROM interpretation_quality q
WHERE q.result = 'interpreted'
    AND q.speech_ended_at + q.total_ms * interval '1 millisecond' < now() - interval '1 minute'
    AND NOT EXISTS (
        SELECT FROM interpretation_playback p
        WHERE p.room_id = q.room_id AND p.utterance_id = q.utterance_id AND p.target_lang = q.target_lang
    );

-- 방과 통역 방향마다 한 줄. 저장하지 않고 조회할 때 계산하므로 늦게 도착한 기록도 들어간다.
CREATE VIEW interpretation_playback_summary AS
WITH totals AS (
    SELECT room_id, source_lang, target_lang,
        count(*) FILTER (WHERE category = 'measured') AS measured_count,
        percentile_disc(0.5) WITHIN GROUP (ORDER BY delay_ms) FILTER (WHERE category = 'measured') AS p50_ms,
        percentile_disc(0.95) WITHIN GROUP (ORDER BY delay_ms) FILTER (WHERE category = 'measured') AS p95_ms,
        -- 재지 못한 말의 completed_ms 는 비어 있어 세거나 계산할 때 빠진다.
        count(completed_ms) AS completed_count,
        percentile_disc(0.5) WITHIN GROUP (ORDER BY completed_ms) AS completed_p50_ms,
        percentile_disc(0.95) WITHIN GROUP (ORDER BY completed_ms) AS completed_p95_ms,
        count(*) FILTER (WHERE category = 'not_played') AS not_played,
        count(*) FILTER (WHERE category = 'unreported') AS unreported,
        count(*) FILTER (WHERE category = 'clock_unsynced') AS clock_unsynced,
        count(*) FILTER (WHERE category = 'unmatched') AS unmatched,
        count(*) FILTER (WHERE category = 'speech_end_unknown') AS speech_end_unknown,
        count(*) FILTER (WHERE category = 'forced_end') AS forced_end,
        -- 게임 중에는 창이 가려지는 것이 실제 사용이라 표본에서 빼지 않고 건수만 함께 보인다.
        count(*) FILTER (WHERE category = 'measured' AND hidden) AS hidden,
        max(clock_error_ms) FILTER (WHERE category = 'measured') AS max_clock_error_ms,
        coalesce(array_agg(DISTINCT client ORDER BY client)
            FILTER (WHERE client IS NOT NULL), '{}') AS clients,
        coalesce(array_agg(DISTINCT web_version ORDER BY web_version)
            FILTER (WHERE web_version IS NOT NULL), '{}') AS web_versions,
        coalesce(array_agg(DISTINCT worker_version ORDER BY worker_version)
            FILTER (WHERE worker_version IS NOT NULL), '{}') AS worker_versions,
        min(occurred_at) AS first_output_at,
        max(occurred_at) AS last_output_at
    FROM interpretation_playback_detail
    GROUP BY room_id, source_lang, target_lang
)
SELECT room_id, source_lang, target_lang, measured_count, p50_ms, p95_ms,
    completed_count, completed_p50_ms, completed_p95_ms,
    not_played, unreported, clock_unsynced, unmatched, speech_end_unknown, forced_end, hidden,
    max_clock_error_ms,
    -- 재지 못한 말이 모두 느렸을 수 있어 5%를 넘으면 표본의 P95 를 믿을 수 없다. 표본이 20개보다 적으면 P95 가
    -- 가장 느린 값 하나와 같다. 소수 오차가 없도록 비율을 곱셈으로 비교한다.
    measured_count >= 20
        AND (unreported + unmatched + clock_unsynced + speech_end_unknown) * 100
            <= (unreported + unmatched + clock_unsynced + speech_end_unknown + measured_count) * 5
        AS p95_confirmed,
    -- 첫 소리만 들린 말도 끝까지 걸린 시간을 모르므로 재지 못한 말로 센다.
    completed_count >= 20
        AND (unreported + unmatched + clock_unsynced + speech_end_unknown + measured_count - completed_count) * 100
            <= (unreported + unmatched + clock_unsynced + speech_end_unknown + measured_count) * 5
        AS completed_p95_confirmed,
    clients, web_versions, worker_versions, first_output_at, last_output_at
FROM totals;
