package com.pingpong.api.call;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import io.swagger.v3.oas.annotations.media.DiscriminatorMapping;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/** 통역 워커가 보내는 이벤트. type 값으로 종류를 구분한다. */
@Schema(
        discriminatorProperty = "type",
        discriminatorMapping = {
            @DiscriminatorMapping(
                    value = "interpretation.status",
                    schema = InterpretationStatusEvent.class),
            @DiscriminatorMapping(
                    value = "voice_clone.status",
                    schema = VoiceCloneStatusEvent.class),
            @DiscriminatorMapping(value = "quality.recorded", schema = QualityRecordedEvent.class),
            @DiscriminatorMapping(
                    value = "playback.recorded",
                    schema = PlaybackRecordedEvent.class),
            @DiscriminatorMapping(
                    value = "utterance.finalized",
                    schema = UtteranceFinalizedEvent.class)
        })
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "type")
@JsonSubTypes({
    @JsonSubTypes.Type(value = InterpretationStatusEvent.class, name = "interpretation.status"),
    @JsonSubTypes.Type(value = VoiceCloneStatusEvent.class, name = "voice_clone.status"),
    @JsonSubTypes.Type(value = QualityRecordedEvent.class, name = "quality.recorded"),
    @JsonSubTypes.Type(value = PlaybackRecordedEvent.class, name = "playback.recorded"),
    @JsonSubTypes.Type(value = UtteranceFinalizedEvent.class, name = "utterance.finalized")
})
sealed interface AiEvent
        permits InterpretationStatusEvent,
                VoiceCloneStatusEvent,
                QualityRecordedEvent,
                PlaybackRecordedEvent,
                UtteranceFinalizedEvent {
    String eventId();

    String roomId();

    Instant at();
}
