package com.pingpong.api.call;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.translation.RecentUtterances;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class InterpretationStatusesTests {
    @Test
    @DisplayName("해당 방의 청자만 장애 상태를 복원하고 중복 발송과 늦은 장애를 무시한다")
    void restoresOnlyAffectedListeners() {
        var members = mock(RoomParticipation.class);
        var publisher = mock(RoomEventPublisher.class);
        var statuses = new InterpretationStatuses(members, publisher);
        var controller =
                new AiEventController(
                        statuses,
                        mock(InterpretationQuality.class),
                        mock(InterpretationPlayback.class),
                        mock(RecentUtterances.class));
        var listener = new RoomParticipant("room", "me");
        when(members.isActive("room", "me")).thenReturn(true);
        var failure =
                new InterpretationStatusEvent(
                        "event1",
                        "room",
                        Instant.EPOCH,
                        new InterpretationStatusData(
                                List.of("me", "me", "left"),
                                InterpretationState.FAILED,
                                ModelStage.TTS));
        var recovered =
                new InterpretationStatusEvent(
                        "event2",
                        "room",
                        Instant.EPOCH.plusSeconds(1),
                        new InterpretationStatusData(
                                List.of("me"), InterpretationState.RECOVERED, null));
        controller.receive(new ReceiveAiEventsRequest(List.of(failure, failure)));
        var failedStatus =
                new InterpretationStatus(InterpretationState.FAILED, InterpretationStage.TTS);
        assertThat(statuses.current(listener)).isEqualTo(failedStatus);
        assertThat(statuses.current(new RoomParticipant("room", "left")))
                .isEqualTo(InterpretationStatus.ok());
        assertThat(statuses.current(new RoomParticipant("other", "me")))
                .isEqualTo(InterpretationStatus.ok());
        controller.receive(new ReceiveAiEventsRequest(List.of(recovered, failure)));
        assertThat(statuses.current(listener).state()).isEqualTo(InterpretationState.RECOVERED);
        verify(publisher).publishInterpretationStatus("room", List.of("me"), failedStatus);
        verify(publisher)
                .publishInterpretationStatus("room", List.of("me"), statuses.current(listener));
        verifyNoMoreInteractions(publisher);
        when(members.isActive("room", "me")).thenReturn(false);
        statuses.removeDeparted();
        assertThat(statuses.current(listener)).isEqualTo(InterpretationStatus.ok());
    }

    @Test
    @DisplayName("발생 시각이 같은 장애와 복구 뒤 재전송된 장애를 무시한다")
    void ignoresRetryAtSameTimestamp() {
        var members = mock(RoomParticipation.class);
        var publisher = mock(RoomEventPublisher.class);
        var statuses = new InterpretationStatuses(members, publisher);
        var listener = new RoomParticipant("room", "me");
        when(members.isActive("room", "me")).thenReturn(true);
        var failure =
                new InterpretationStatusEvent(
                        "event1",
                        "room",
                        Instant.EPOCH,
                        new InterpretationStatusData(
                                List.of("me"), InterpretationState.FAILED, ModelStage.TTS));
        var recovered =
                new InterpretationStatusEvent(
                        "event2",
                        "room",
                        Instant.EPOCH,
                        new InterpretationStatusData(
                                List.of("me"), InterpretationState.RECOVERED, null));
        statuses.receive(failure);
        statuses.receive(recovered);
        assertThat(statuses.current(listener).state()).isEqualTo(InterpretationState.RECOVERED);
        statuses.receive(failure);
        assertThat(statuses.current(listener).state()).isEqualTo(InterpretationState.RECOVERED);
        verify(publisher, times(2))
                .publishInterpretationStatus(eq("room"), eq(List.of("me")), any());
    }
}
