package com.pingpong.api.call;

import com.pingpong.api.common.Lang;
import java.sql.Types;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 발화별 통역 지연을 저장하고 방마다 집계한다. */
@Repository
class InterpretationQuality {
    private final JdbcClient jdbc;

    InterpretationQuality(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 없는 방의 기록은 버린다. 오류로 돌려주면 워커가 함께 보낸 다른 기록까지 계속 재전송한다. */
    void save(QualityRecordedEvent event) {
        var data = event.data();
        jdbc.sql(
                        """
                        INSERT INTO interpretation_quality
                            (event_id, room_id, utterance_id, source_lang, target_lang, speech_ended_at,
                             endpoint_detected_at, stt_ms, translation_ms, tts_ms, total_ms, result, failed_stage)
                        SELECT :event, room_id, :utterance, :source, :target, :ended,
                               :detected, :stt, :translation, :tts, :total, :result, :failed
                        FROM rooms WHERE room_id = :room
                        ON CONFLICT (event_id) DO NOTHING
                        """)
                .param("event", event.eventId())
                .param("room", event.roomId())
                .param("utterance", data.utteranceId())
                .param("source", code(data.sourceLang()))
                .param("target", code(data.targetLang()))
                .param("ended", data.speechEndedAt().atOffset(ZoneOffset.UTC))
                .param("detected", data.endpointDetectedAt().atOffset(ZoneOffset.UTC))
                .param("stt", data.stageMs().stt(), Types.INTEGER)
                .param("translation", data.stageMs().translation(), Types.INTEGER)
                .param("tts", data.stageMs().tts(), Types.INTEGER)
                .param("total", data.totalMs(), Types.INTEGER)
                .param("result", code(data.result()))
                .param("failed", code(data.failedStage()), Types.VARCHAR)
                .update();
    }

    List<RoomMetricsResponse.Direction> summarize(String roomId) {
        // shortcut: 20초를 넘겨 중간에 끊은 말은 말끝이 아니라서 판정 시간이 0에 가깝다. 100ms 미만이면
        // 지연 계산에서 뺀다. 말끝 판단이 100ms보다 빨라지면 끊은 말을 따로 표시해야 한다.
        return jdbc.sql(
                        """
                        SELECT source_lang, target_lang,
                            count(*) FILTER (WHERE measured) AS utterance_count,
                            count(*) FILTER (WHERE result = 'interpreted') AS interpreted,
                            count(*) FILTER (WHERE result = 'original') AS original,
                            count(*) FILTER (WHERE result = 'live') AS live,
                            count(*) FILTER (WHERE result = 'skipped') AS skipped,
                            percentile_disc(0.5) WITHIN GROUP (ORDER BY total_ms) FILTER (WHERE measured) AS p50,
                            percentile_disc(0.95) WITHIN GROUP (ORDER BY total_ms) FILTER (WHERE measured) AS p95
                        FROM (
                            SELECT source_lang, target_lang, result, total_ms,
                                result = 'interpreted' AND total_ms IS NOT NULL
                                    AND endpoint_detected_at - speech_ended_at >= interval '100 milliseconds'
                                    AS measured
                            FROM interpretation_quality WHERE room_id = ?
                        ) records
                        GROUP BY source_lang, target_lang
                        ORDER BY source_lang, target_lang
                        """)
                .param(roomId)
                .query((row, index) ->
                        new RoomMetricsResponse.Direction(
                                lang(row.getString("source_lang")),
                                lang(row.getString("target_lang")),
                                row.getInt("utterance_count"),
                                row.getInt("interpreted"),
                                row.getInt("original"),
                                row.getInt("live"),
                                row.getInt("skipped"),
                                row.getObject("p50", Integer.class),
                                row.getObject("p95", Integer.class)))
                .list();
    }

    private static @Nullable String code(@Nullable Enum<?> value) {
        return value == null ? null : value.name().toLowerCase(Locale.ROOT);
    }

    private static Lang lang(String code) {
        return Lang.valueOf(code.toUpperCase(Locale.ROOT));
    }
}
