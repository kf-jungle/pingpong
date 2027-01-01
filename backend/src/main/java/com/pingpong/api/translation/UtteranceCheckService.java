package com.pingpong.api.translation;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.time.Instant;
import org.springframework.stereotype.Service;

/** 청자가 고른 말이 어떻게 전달됐는지 만들어 화자에게만 보낸다. */
@Service
class UtteranceCheckService {

    private final RecentUtterances utterances;
    private final UtteranceChecker checker;
    private final RoomParticipation participation;
    private final RoomEventPublisher events;
    private final AiQuota quota;

    UtteranceCheckService(
            RecentUtterances utterances,
            UtteranceChecker checker,
            RoomParticipation participation,
            RoomEventPublisher events,
            AiQuota quota) {
        this.utterances = utterances;
        this.checker = checker;
        this.participation = participation;
        this.events = events;
        this.quota = quota;
    }

    /**
     * 원문과 역번역은 화자에게만 보내고, 요청한 사람에게는 돌려주지 않는다.
     *
     * <p>같은 말을 같은 언어로 다시 요청하면 만들어 둔 결과를 한 번 더 보낸다. 화자의 연결이 끊겨 받지 못했을 수 있다.
     *
     * <p>들은 언어는 워커가 말과 함께 보낸 값에서 찾는다. 통화 중에 바꿀 수 있어 화면의 지금 설정으로는 알 수 없다.
     */
    void report(RoomParticipant me, String utteranceId) {
        var personId =
                participation
                        .findPersonId(me.roomId(), me.participantId())
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        var utterance =
                utterances
                        .find(me.roomId(), utteranceId)
                        .orElseThrow(() -> new ApiException(ErrorCode.UTTERANCE_EXPIRED));
        var lang = utterance.listeners().get(me.participantId());
        if (lang == null || !utterance.translations().containsKey(lang)) {
            throw new ApiException(ErrorCode.UTTERANCE_EXPIRED);
        }
        var game = participation.findGame(me.roomId());
        var check = utterance.checks().get(lang);
        if (check == null) quota.use(personId);
        // 퇴장 정리는 몇 초 늦을 수 있다. 보내기 바로 전에 확인해, 나갔거나 동의를 끈 사람의 말은 밖으로 보내지 않는다.
        var speaker = new RoomParticipant(me.roomId(), utterance.speakerId());
        if (!participation.allowsKeepingSpeech(speaker, Instant.now())) {
            throw new ApiException(ErrorCode.UTTERANCE_EXPIRED);
        }
        if (check == null) {
            check = checker.check(utterance, lang, game);
            // AI 를 기다리는 사이 화자가 나갔거나 30분이 지났으면 만든 결과도 버린다.
            if (!utterances.addCheck(me.roomId(), utterance, check)) {
                throw new ApiException(ErrorCode.UTTERANCE_EXPIRED);
            }
        }
        events.publishUtteranceReported(me.roomId(), utterance.speakerId(), check);
    }
}
