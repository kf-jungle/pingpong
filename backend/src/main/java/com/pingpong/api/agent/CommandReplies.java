package com.pingpong.api.agent;

import com.pingpong.api.agent.PendingCommands.Confirmation;
import com.pingpong.api.agent.PendingCommands.Question;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.websocket.RoomEventPublisher;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** 명령의 결과와 질문을 명령한 사람의 화면에만 알린다. */
@Component
class CommandReplies {

    private final RoomEventPublisher publisher;
    private final PendingCommands pending;

    CommandReplies(RoomEventPublisher publisher, PendingCommands pending) {
        this.publisher = publisher;
        this.pending = pending;
    }

    Outcome done(Turn turn, String command, @Nullable Object values, String text) {
        return done(turn, command, values, text, text);
    }

    /**
     * @param spoken 화면과 다르게 읽어야 하거나(방 코드) 소리로 듣지 않기로 했으면(null) 따로 정한다.
     */
    Outcome done(
            Turn turn,
            String command,
            @Nullable Object values,
            String shown,
            @Nullable String spoken) {
        return show(turn, VoiceCommandState.DONE, command, values, null, shown, spoken);
    }

    /** 되묻고 답을 기다린다. */
    Outcome ask(Question question) {
        return ask(question, question.shown(), question.spoken());
    }

    Outcome ask(Question question, String shown, String spoken) {
        pending.hold(question);
        return show(
                question.turn(),
                VoiceCommandState.CLARIFYING,
                question.command(),
                null,
                null,
                shown,
                spoken);
    }

    /** 실행할 내용을 보여 주고 확인을 기다린다. */
    Outcome confirm(Confirmation confirmation, Object values, String text) {
        pending.hold(confirmation);
        return showConfirmation(confirmation.turn(), confirmation.command(), values, text);
    }

    /** 이미 기다리고 있는 확인의 내용을 바꿀 때는 {@link PendingCommands#hold} 없이 이것만 부른다. */
    Outcome showConfirmation(Turn turn, String command, Object values, String text) {
        publisher.publishAgentConfirmRequest(
                turn.me().roomId(),
                turn.me().participantId(),
                new AgentConfirmRequest(turn.commandId(), command, values, text));
        return new Outcome(
                new AgentReply(
                        turn.commandId(),
                        VoiceCommandState.NEEDS_CONFIRM,
                        command,
                        values,
                        null,
                        text),
                new VoiceCommandReply(text, turn.lang()));
    }

    Outcome cancelled(Turn turn) {
        return finish(
                turn, VoiceCommandState.CANCELLED, null, VoiceCommandTexts.cancelled(turn.lang()));
    }

    Outcome fail(Turn turn, ErrorCode code) {
        return fail(turn, code, VoiceCommandTexts.failed(turn.lang(), code));
    }

    Outcome fail(Turn turn, ErrorCode code, @Nullable String text) {
        return finish(turn, stateOf(code), code, text);
    }

    /** 다시 해도 같은 까닭으로 막히면 거절, 지금만 안 된 것이면 실패로 알린다. */
    static VoiceCommandState stateOf(ErrorCode code) {
        return switch (code) {
            case CONSENT_REQUIRED, AI_LIMIT_REACHED, FORBIDDEN, INVALID_REQUEST ->
                    VoiceCommandState.REJECTED;
            default -> VoiceCommandState.FAILED;
        };
    }

    Outcome finish(
            Turn turn, VoiceCommandState state, @Nullable ErrorCode code, @Nullable String text) {
        return show(turn, state, null, null, code == null ? null : code.name(), text, text);
    }

    private Outcome show(
            Turn turn,
            VoiceCommandState state,
            @Nullable String command,
            @Nullable Object values,
            @Nullable String code,
            @Nullable String shown,
            @Nullable String spoken) {
        var reply = new AgentReply(turn.commandId(), state, command, values, code, shown);
        publisher.publishAgentReply(turn.me().roomId(), turn.me().participantId(), reply);
        return new Outcome(
                reply, spoken == null ? null : new VoiceCommandReply(spoken, turn.lang()));
    }
}
