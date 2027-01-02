package com.pingpong.api.call;

import com.pingpong.api.common.Lang;
import java.sql.ResultSet;
import java.sql.SQLException;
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
                             endpoint_detected_at, stt_ms, translation_ms, tts_ms, total_ms, result, failed_stage,
                             audio_ms, voice)
                        SELECT :event, room_id, :utterance, :source, :target, :ended,
                               :detected, :stt, :translation, :tts, :total, :result, :failed,
                               :audio, :voice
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
                .param("audio", data.audioMs(), Types.INTEGER)
                .param("voice", code(data.voice()), Types.VARCHAR)
                .update();
    }

    List<RoomMetricsResponse.Direction> summarize(String roomId) {
        // 지연 계산에 넣을 말(measured)은 뷰가 정한다. 두 기록은 따로 오므로 한쪽만 있는 방향도 보여 준다.
        return jdbc.sql(
                        """
                        WITH worker AS (
                            SELECT source_lang, target_lang,
                                count(*) FILTER (WHERE measured) AS utterance_count,
                                count(*) FILTER (WHERE result = 'interpreted') AS interpreted,
                                count(*) FILTER (WHERE result = 'original') AS original,
                                count(*) FILTER (WHERE result = 'live') AS live,
                                count(*) FILTER (WHERE result = 'skipped') AS skipped,
                                percentile_disc(0.5) WITHIN GROUP (ORDER BY total_ms)
                                    FILTER (WHERE measured) AS worker_p50_ms,
                                percentile_disc(0.95) WITHIN GROUP (ORDER BY total_ms)
                                    FILTER (WHERE measured) AS worker_p95_ms
                            FROM interpretation_quality_detail
                            WHERE room_id = :room
                            GROUP BY source_lang, target_lang
                        )
                        SELECT *
                        FROM worker
                        FULL JOIN (SELECT * FROM interpretation_playback_summary WHERE room_id = :room) playback
                            USING (source_lang, target_lang)
                        ORDER BY source_lang, target_lang
                        """)
                .param("room", roomId)
                .query((row, index) ->
                        new RoomMetricsResponse.Direction(
                                lang(row.getString("source_lang")),
                                lang(row.getString("target_lang")),
                                row.getInt("utterance_count"),
                                row.getInt("interpreted"),
                                row.getInt("original"),
                                row.getInt("live"),
                                row.getInt("skipped"),
                                row.getObject("worker_p50_ms", Integer.class),
                                row.getObject("worker_p95_ms", Integer.class),
                                playback(row)))
                .list();
    }

    private static RoomMetricsResponse.@Nullable Playback playback(ResultSet row)
            throws SQLException {
        if (row.getObject("measured_count") == null) return null;
        return new RoomMetricsResponse.Playback(
                row.getInt("measured_count"),
                row.getObject("p50_ms", Integer.class),
                row.getObject("p95_ms", Integer.class),
                row.getBoolean("p95_confirmed"),
                row.getInt("completed_count"),
                row.getObject("completed_p50_ms", Integer.class),
                row.getObject("completed_p95_ms", Integer.class),
                row.getBoolean("completed_p95_confirmed"),
                row.getInt("not_played"),
                row.getInt("unreported"),
                row.getInt("clock_unsynced"),
                row.getInt("unmatched"),
                row.getInt("speech_end_unknown"),
                row.getInt("forced_end"));
    }

    static @Nullable String code(@Nullable Enum<?> value) {
        return value == null ? null : value.name().toLowerCase(Locale.ROOT);
    }

    private static Lang lang(String code) {
        return Lang.valueOf(code.toUpperCase(Locale.ROOT));
    }
}
