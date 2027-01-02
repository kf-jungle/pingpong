package com.pingpong.api.agent;

import com.pingpong.api.agent.VoiceCommandInterpreter.CreateRoomCommand;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.profile.MemberAccounts;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * 방 밖의 입력창. 여기서 할 수 있는 명령은 방 만들기뿐이라, 해석하지 않고 적은 문장으로 바로 초안을 만든다.
 *
 * <p>아무것도 저장하지 않고 답을 기다리지도 않는다. 화면이 초안을 보여 주고 사용자가 방을 만든다.
 */
@Service
class HomeCommandService {

    private final RoomDraftService drafts;
    private final MemberAccounts accounts;

    HomeCommandService(RoomDraftService drafts, MemberAccounts accounts) {
        this.drafts = drafts;
        this.accounts = accounts;
    }

    AgentReply message(String userId, String text) {
        var saved = accounts.get(userId).speakLang();
        var lang = saved == null ? Lang.KO : saved;
        var sentence = text;
        if (SlashCommand.matches(text)) {
            switch (SlashCommand.read(text, List.of(), List.of())) {
                case SlashCommand.Understood(CreateRoomCommand(var asked)) -> sentence = asked;
                case SlashCommand.WrongForm(var slash) when !slash.inRoomOnly() -> {
                    return reject(
                            ErrorCode.INVALID_REQUEST,
                            SharedCommandTexts.wrongForm(lang, slash.form(lang)));
                }
                case SlashCommand.Unknown() -> {
                    return reject(
                            ErrorCode.COMMAND_NOT_FOUND, SharedCommandTexts.unknownCommand(lang));
                }
                default -> {
                    return reject(ErrorCode.INVALID_REQUEST, SharedCommandTexts.roomOnly(lang));
                }
            }
        }
        DraftRoomResponse draft;
        try {
            draft = drafts.draft(userId, sentence);
        } catch (ApiException ex) {
            var code = ex.errorCode();
            return reply(
                    CommandReplies.stateOf(code),
                    null,
                    null,
                    code,
                    // 방에서 나가라는 말이 들어 있어 방 밖에서는 쓸 수 없다. 화면이 동의 창을 연다.
                    code == ErrorCode.CONSENT_REQUIRED
                            ? null
                            : VoiceCommandTexts.failed(lang, code));
        }
        return reply(
                VoiceCommandState.NEEDS_CONFIRM,
                "create_room",
                draft,
                null,
                SharedCommandTexts.confirmRoom(lang, draft.name(), false));
    }

    private static AgentReply reject(ErrorCode code, String text) {
        return reply(VoiceCommandState.REJECTED, null, null, code, text);
    }

    private static AgentReply reply(
            VoiceCommandState state,
            @Nullable String command,
            @Nullable Object values,
            @Nullable ErrorCode code,
            @Nullable String text) {
        return new AgentReply(
                Turn.newCommandId(),
                state,
                command,
                values,
                code == null ? null : code.name(),
                text);
    }
}
