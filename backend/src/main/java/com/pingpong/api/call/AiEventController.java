package com.pingpong.api.call;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.translation.RecentUtterances;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "내부 API (통역 워커)")
@RestController
class AiEventController {
    private final InterpretationStatuses statuses;
    private final InterpretationQuality quality;
    private final InterpretationPlayback playback;
    private final RecentUtterances utterances;

    AiEventController(
            InterpretationStatuses statuses,
            InterpretationQuality quality,
            InterpretationPlayback playback,
            RecentUtterances utterances) {
        this.statuses = statuses;
        this.quality = quality;
        this.playback = playback;
        this.utterances = utterances;
    }

    @Operation(
            summary = "통역 상태, 목소리 복제 상태, 품질 기록 전달 (여러 건)",
            description =
                    """
                    **우선순위:** P0 · **인증:** Service(서버 간 토큰)

                    - 브라우저가 부르지 않는다. 경로에 `/api/v1`이 붙지 않는다.
                    - 상태는 바로 보내고 품질 기록은 모아서 보낸다. 응답을 받지 못하면 같은 `event_id`로 다시 보내고, 서버는 이미 처리한 `event_id`를 건너뛴다.
                    - 하나라도 형식이 틀리면 422, 지원하지 않는 종류면 501이고 묶음 전체를 처리하지 않는다. 하나씩 나눠 다시 보내고, 그래도 거절된 것만 버린다.
                    - `quality.recorded`에 음성과 대화 내용은 넣지 않는다.
                    - `playback.recorded`는 청자 기기에서 통역음이 처음과 끝까지 들린 때다. 발화와 청자마다 한 건씩 보내고, 재지 못했으면 이유를 적는다. 음성, 대화 내용, 참여자 ID는 넣지 않는다.
                    - `utterance.finalized`의 글은 통역 확인 요청에 쓰려고 Redis에 최대 30분 둔다. 나갔거나 필수 동의가 꺼진 화자의 글과, 지금 안내에 동의하기 전에 시작한 말은 버린다.
                    - `glossary.candidate`(P2)는 필드가 미정이라 넣지 않았다.\
                    """)
    @SecurityRequirement(name = "workerToken")
    @ApiResponse(responseCode = "204", description = "처리 완료. 응답 본문 없음")
    @PostMapping("/internal/ai-events")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void receive(@Valid @RequestBody ReceiveAiEventsRequest request) {
        // 지원하지 않는 종류가 섞여 있으면 일부만 처리하고 성공을 돌려주지 않는다.
        if (request.events().stream().anyMatch(VoiceCloneStatusEvent.class::isInstance)) {
            throw new ResponseStatusException(HttpStatus.NOT_IMPLEMENTED);
        }
        for (var event : request.events()) {
            if (event instanceof InterpretationStatusEvent status) statuses.receive(status);
            else if (event instanceof QualityRecordedEvent recorded) quality.save(recorded);
            else if (event instanceof PlaybackRecordedEvent played) playback.save(played);
            else if (event instanceof UtteranceFinalizedEvent finalized) keep(finalized);
        }
    }

    private void keep(UtteranceFinalizedEvent event) {
        var data = event.data();
        utterances.keep(
                new RoomParticipant(event.roomId(), data.participantId()),
                data.utteranceId(),
                data.sourceLang(),
                data.sourceText(),
                data.translations(),
                data.listeners(),
                data.startedAt(),
                event.at());
    }
}
