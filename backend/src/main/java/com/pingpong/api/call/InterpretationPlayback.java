package com.pingpong.api.call;

import static com.pingpong.api.call.InterpretationQuality.code;

import java.sql.Types;
import java.time.ZoneOffset;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 청자 기기에서 통역음이 처음과 끝까지 들린 때를 발화와 청자마다 저장한다. 집계는 interpretation_playback_summary 뷰가 한다. */
@Repository
class InterpretationPlayback {
    private final JdbcClient jdbc;

    InterpretationPlayback(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 없는 방의 기록은 버린다. 오류로 돌려주면 워커가 함께 보낸 다른 기록까지 계속 재전송한다. */
    void save(PlaybackRecordedEvent event) {
        var data = event.data();
        jdbc.sql(
                        """
                        INSERT INTO interpretation_playback
                            (event_id, room_id, utterance_id, listener_ref, source_lang, target_lang, occurred_at,
                             status, reason, device_speech_end_ms, endpoint_ms, output_ms, first_sound_ms,
                             last_sound_ms, clock_error_ms, forced_end, hidden, client, web_version, worker_version)
                        SELECT :event, room_id, :utterance, :listener, :source, :target, :occurred,
                               :status, :reason, :speechEnd, :endpoint, :output, :firstSound,
                               :lastSound, :clockError, :forcedEnd, :hidden, :client, :web, :worker
                        FROM rooms WHERE room_id = :room
                        ON CONFLICT (event_id) DO NOTHING
                        """)
                .param("event", event.eventId())
                .param("room", event.roomId())
                .param("utterance", data.utteranceId())
                .param("listener", data.listenerRef())
                .param("source", code(data.sourceLang()))
                .param("target", code(data.targetLang()))
                .param("occurred", event.at().atOffset(ZoneOffset.UTC))
                .param("status", code(data.status()))
                .param("reason", code(data.reason()), Types.VARCHAR)
                .param("speechEnd", data.deviceSpeechEndMs(), Types.INTEGER)
                .param("endpoint", data.endpointMs())
                .param("output", data.outputMs())
                .param("firstSound", data.firstSoundMs(), Types.INTEGER)
                .param("lastSound", data.lastSoundMs(), Types.INTEGER)
                .param("clockError", data.clockErrorMs(), Types.INTEGER)
                .param("forcedEnd", data.forcedEnd())
                .param("hidden", data.hidden(), Types.BOOLEAN)
                .param("client", data.client(), Types.VARCHAR)
                .param("web", data.webVersion(), Types.VARCHAR)
                .param("worker", data.workerVersion(), Types.VARCHAR)
                .update();
    }
}
