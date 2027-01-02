-- 단일 신고와 기존 행은 reason_code만 사용한다. 여러 사유도 증거와 만료 시각은 한 행에 둔다.
ALTER TABLE reports ADD COLUMN reason_codes text[],
    ADD CONSTRAINT reports_multiple_reasons CHECK (
        reason_codes IS NULL OR (
            cardinality(reason_codes) >= 2
            AND array_ndims(reason_codes) = 1
            AND array_lower(reason_codes, 1) = 1
            AND reason_codes[1] = reason_code
            AND array_position(reason_codes, NULL) IS NULL
            AND ('OTHER' <> ALL(reason_codes) OR (
                description IS NOT NULL
                AND description ~ '[^[:space:]]'
            ))
        )
    );

CREATE INDEX idx_reports_server_review ON reports (context_server_id, created_at DESC, report_id DESC)
    WHERE context_type IN ('SERVER_CHAT', 'SERVER_VOICE') AND target_type IN ('USER', 'MESSAGE');
