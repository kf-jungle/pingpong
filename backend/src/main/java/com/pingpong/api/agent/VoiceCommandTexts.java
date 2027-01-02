package com.pingpong.api.agent;

import com.pingpong.api.agent.VolumeChange.Mode;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipantResponse;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;

/** 명령한 사람에게 들려주고 보여 줄 말. 명령한 언어로 답한다. 게임 중에 들으므로 짧게 쓴다. */
final class VoiceCommandTexts {

    private VoiceCommandTexts() {}

    static String askWho(Lang lang, PlayerChange change) {
        return switch (change) {
            case VolumeChange volume -> askWhoseVolume(lang, volume);
            case MuteChange(var muted) ->
                    switch (lang) {
                        case KO -> muted ? "누구 소리를 끌까요?" : "누구 소리를 다시 켤까요?";
                        case EN -> muted ? "Who should I mute?" : "Who should I unmute?";
                        case JA -> muted ? "誰をミュートしますか？" : "誰のミュートを解除しますか？";
                        case ZH -> muted ? "要将谁静音？" : "要取消谁的静音？";
                    };
            case OriginalChange(var on) ->
                    switch (lang) {
                        case KO -> on ? "누구 원음을 함께 들려드릴까요?" : "누구 원음을 끌까요?";
                        case EN ->
                                on
                                        ? "Whose original voice should I play?"
                                        : "Whose original voice should I turn off?";
                        case JA -> on ? "誰の原音を流しますか？" : "誰の原音をオフにしますか？";
                        case ZH -> on ? "要播放谁的原声？" : "要关闭谁的原声？";
                    };
        };
    }

    private static String askWhoseVolume(Lang lang, VolumeChange change) {
        if (change.mode() == Mode.SET) {
            return switch (lang) {
                case KO -> "누구 소리를 바꿀까요?";
                case EN -> "Whose volume should I change?";
                case JA -> "誰の音量を変えますか？";
                case ZH -> "要调整谁的音量？";
            };
        }
        boolean quieter = change.value() < 100;
        return switch (lang) {
            case KO -> quieter ? "누구 소리를 줄일까요?" : "누구 소리를 키울까요?";
            case EN -> quieter ? "Who should I turn down?" : "Who should I turn up?";
            case JA -> quieter ? "誰の音量を下げますか？" : "誰の音量を上げますか？";
            case ZH -> quieter ? "要调低谁的音量？" : "要调高谁的音量？";
        };
    }

    /** 이름으로는 고를 수 없을 때 번호를 알려 준다. */
    static String askNumber(Lang lang, List<RoomParticipantResponse> people) {
        return switch (lang) {
            case KO -> "이름이 같은 사람이 있어요. 번호로 말해 주세요. " + list(people, "%d번 %s", ", ") + ".";
            case EN ->
                    "More than one player has that name. Please say the number. "
                            + list(people, "Number %d, %s", "; ")
                            + ".";
            case JA -> "同じ名前の人がいます。番号で答えてください。" + list(people, "%d番、%s", "。") + "。";
            case ZH -> "有同名的玩家，请说编号。" + list(people, "%d号，%s", "；") + "。";
        };
    }

    /** 글로 물을 때는 누구를 고를 수 있는지 함께 보여 준다. 말로 물을 때는 길어서 읽지 않는다. */
    static String askWithList(Lang lang, String question, List<RoomParticipantResponse> people) {
        return question
                + " "
                + SharedCommandTexts.numbered(
                        lang,
                        people.stream()
                                .map(it ->
                                        new SharedCommandTexts.Numbered<>(
                                                it.number(), it.nickname()))
                                .toList());
    }

    private static String list(
            List<RoomParticipantResponse> people, String format, String separator) {
        return people.stream()
                .map(it -> format.formatted(it.number(), it.nickname()))
                .collect(Collectors.joining(separator));
    }

    static String volumeChanged(Lang lang, String nickname, int before, int after) {
        if (before == after) {
            var unchanged =
                    switch (lang) {
                        case KO -> "%s 소리는 이미 %d%%예요.";
                        case EN -> "%s is already at %d%%.";
                        case JA -> "%sさんの音量はすでに%d%%です。";
                        case ZH -> "%s的音量已经是%d%%。";
                    };
            return unchanged.formatted(nickname, after);
        }
        boolean quieter = after < before;
        var changed =
                switch (lang) {
                    case KO -> quieter ? "%s 소리를 줄였어요." : "%s 소리를 키웠어요.";
                    case EN -> quieter ? "Turned %s down." : "Turned %s up.";
                    case JA -> quieter ? "%sさんの音量を下げました。" : "%sさんの音量を上げました。";
                    case ZH -> quieter ? "已调低%s的音量。" : "已调高%s的音量。";
                };
        return changed.formatted(nickname);
    }

    static String muteChanged(Lang lang, String nickname, boolean muted) {
        var changed =
                switch (lang) {
                    case KO -> muted ? "%s 소리를 껐어요." : "%s 소리를 다시 켰어요.";
                    case EN -> muted ? "Muted %s." : "Unmuted %s.";
                    case JA -> muted ? "%sさんをミュートしました。" : "%sさんのミュートを解除しました。";
                    case ZH -> muted ? "已将%s静音。" : "已取消%s的静音。";
                };
        return changed.formatted(nickname);
    }

    /** 음량을 바꿔도 음소거는 풀리지 않는다. 바꿨다고만 하면 소리가 안 나는 까닭을 알 수 없다. */
    static String stillMuted(Lang lang) {
        return switch (lang) {
            case KO -> " 지금은 음소거 중이에요.";
            case EN -> " They are still muted.";
            case JA -> "今はミュート中です。";
            case ZH -> "目前仍为静音。";
        };
    }

    /** 같은 언어를 쓰는 사람이 모두 바뀌므로 사람이 아니라 언어로 알린다. */
    static String originalChanged(Lang lang, Lang spoken, boolean on) {
        var changed =
                switch (lang) {
                    case KO -> on ? "%s 원음도 함께 들려드릴게요." : "%s 원음을 껐어요.";
                    case EN -> on ? "Playing the original %s too." : "Turned off the original %s.";
                    case JA -> on ? "%sの原音も一緒に流します。" : "%sの原音をオフにしました。";
                    case ZH -> on ? "也会播放%s原声。" : "已关闭%s原声。";
                };
        return changed.formatted(languageName(lang, spoken));
    }

    static String notInterpreted(Lang lang, Lang spoken) {
        var text =
                switch (lang) {
                    case KO -> "%s는 통역 없이 원음으로 듣고 있어요.";
                    case EN -> "You already hear %s without interpretation.";
                    case JA -> "%sは通訳なしの原音で聞こえています。";
                    case ZH -> "%s没有经过翻译，听到的就是原声。";
                };
        return text.formatted(languageName(lang, spoken));
    }

    static String originalOnly(Lang lang) {
        return switch (lang) {
            case KO -> "지금은 통역을 끄고 원음만 듣고 있어요.";
            case EN -> "Interpretation is off, so you only hear the original voices.";
            case JA -> "今は通訳をオフにして、原音だけを聞いています。";
            case ZH -> "现在已关闭翻译，只播放原声。";
        };
    }

    /** 네 언어로 부르는 이름과 언어 코드 가운데 하나를 적었으면 그 언어 */
    static Optional<Lang> findLanguage(String written) {
        return Stream.of(Lang.values())
                .filter(it -> languageNames(it).stream().anyMatch(written::equalsIgnoreCase))
                .findFirst();
    }

    static List<String> languageNames(Lang spoken) {
        return Stream.concat(
                        Stream.of(Lang.values()).map(it -> languageName(it, spoken)),
                        Stream.of(spoken.name()))
                .toList();
    }

    static String languageName(Lang lang, Lang spoken) {
        return switch (lang) {
            case KO ->
                    switch (spoken) {
                        case KO -> "한국어";
                        case EN -> "영어";
                        case JA -> "일본어";
                        case ZH -> "중국어";
                    };
            case EN ->
                    switch (spoken) {
                        case KO -> "Korean";
                        case EN -> "English";
                        case JA -> "Japanese";
                        case ZH -> "Chinese";
                    };
            case JA ->
                    switch (spoken) {
                        case KO -> "韓国語";
                        case EN -> "英語";
                        case JA -> "日本語";
                        case ZH -> "中国語";
                    };
            case ZH ->
                    switch (spoken) {
                        case KO -> "韩语";
                        case EN -> "英语";
                        case JA -> "日语";
                        case ZH -> "中文";
                    };
        };
    }

    static String cancelled(Lang lang) {
        return switch (lang) {
            case KO -> "취소했어요.";
            case EN -> "Cancelled.";
            case JA -> "キャンセルしました。";
            case ZH -> "已取消。";
        };
    }

    static String noOneElse(Lang lang) {
        return switch (lang) {
            case KO -> "지금 방에 다른 사람이 없어요.";
            case EN -> "No one else is in the room.";
            case JA -> "今、部屋には他に誰もいません。";
            case ZH -> "房间里现在没有其他人。";
        };
    }

    /**
     * @param code 아직 만들지 않았으면 null
     */
    static String roomCode(Lang lang, @Nullable String code) {
        if (code == null) {
            return switch (lang) {
                case KO -> "아직 방 코드가 없어요. 화면에서 코드 발급을 눌러 주세요.";
                case EN -> "There is no room code yet. You can create one on the screen.";
                case JA -> "部屋コードはまだありません。画面から発行できます。";
                case ZH -> "还没有房间代码，可以在页面上生成。";
            };
        }
        return switch (lang) {
            case KO -> "방 코드예요. " + code + ".";
            case EN -> "The room code is " + code + ".";
            case JA -> "部屋コードは" + code + "です。";
            case ZH -> "房间代码是" + code + "。";
        };
    }

    static String confirmTerm(Lang lang, String word, String meaning) {
        return switch (lang) {
            case KO ->
                    word
                            + particle(word, "을", "를")
                            + " "
                            + meaning
                            + particle(meaning, "으로", "로")
                            + " 통역할까요?";
            case EN -> "Should I interpret \"%s\" as \"%s\"?".formatted(word, meaning);
            case JA -> "「%s」を「%s」という意味で通訳しますか？".formatted(word, meaning);
            case ZH -> "要把“%s”按“%s”的意思翻译吗？".formatted(word, meaning);
        };
    }

    static String termSaved(Lang lang, String word, String meaning) {
        return switch (lang) {
            case KO ->
                    "이제 "
                            + word
                            + particle(word, "을", "를")
                            + " "
                            + meaning
                            + particle(meaning, "으로", "로")
                            + " 통역할게요.";
            case EN -> "From now on, \"%s\" means \"%s\".".formatted(word, meaning);
            case JA -> "これから「%s」を「%s」という意味で通訳します。".formatted(word, meaning);
            case ZH -> "从现在起，“%s”会按“%s”的意思翻译。".formatted(word, meaning);
        };
    }

    /** 받침에 맞는 조사. 한글이 아닌 글자로 끝나면 읽는 소리를 알 수 없어 받침이 없는 것으로 본다. */
    private static String particle(String word, String closed, String open) {
        int last = word.charAt(word.length() - 1) - '가';
        if (last < 0 || last > '힣' - '가') return open;
        int consonant = last % 28;
        // "절벽으로"와 달리 "교실로"는 ㄹ 받침이어도 "로"를 쓴다.
        boolean rieul = consonant == 8 && open.equals("로");
        return consonant == 0 || rieul ? open : closed;
    }

    /** 용어를 바꾸지 못하면 늘 전에 쓰던 뜻이 그대로 남는다. */
    static @Nullable String termFailed(Lang lang, ErrorCode code) {
        return switch (code) {
            case CONSENT_REQUIRED, AI_LIMIT_REACHED -> failed(lang, code);
            case TERM_CONFLICT ->
                    switch (lang) {
                        case KO -> "그사이 다른 사람이 이 용어를 바꿨어요. 용어집을 보고 다시 불러 주세요.";
                        case EN ->
                                "Someone else just changed that term. Please check the glossary and"
                                        + " call me again.";
                        case JA -> "その間に他の人がこの用語を変更しました。用語集を確認してもう一度呼んでください。";
                        case ZH -> "刚才有其他人修改了这个用语，请查看用语集后再叫我。";
                    };
            case ROOM_GAME_CHANGED ->
                    switch (lang) {
                        case KO -> "그사이 방의 게임이 바뀌어서 저장하지 않았어요.";
                        case EN -> "The room's game changed, so I didn't save it.";
                        case JA -> "その間に部屋のゲームが変わったため、保存しませんでした。";
                        case ZH -> "房间的游戏刚才变了，所以没有保存。";
                    };
            case INVALID_REQUEST ->
                    switch (lang) {
                        case KO -> "말이 너무 길어서 용어로 저장할 수 없어요.";
                        case EN -> "That's too long to save as a term.";
                        case JA -> "長すぎるため、用語として保存できません。";
                        case ZH -> "内容太长，无法保存为用语。";
                    };
            case AI_FAILED ->
                    switch (lang) {
                        case KO -> "번역을 만들지 못해서 바꾸지 않았어요. 잠시 뒤에 다시 불러 주세요.";
                        case EN ->
                                "I couldn't make the translations, so nothing changed. Please try"
                                        + " again shortly.";
                        case JA -> "翻訳を作れなかったため、変更していません。しばらくしてからもう一度呼んでください。";
                        case ZH -> "未能生成翻译，所以没有更改，请稍后再叫我。";
                    };
            default ->
                    switch (lang) {
                        case KO -> "용어를 저장하지 못했어요. 통역은 전처럼 해요.";
                        case EN -> "I couldn't save the term. Interpretation stays as before.";
                        case JA -> "用語を保存できませんでした。通訳は前のままです。";
                        case ZH -> "未能保存用语，翻译保持不变。";
                    };
        };
    }

    /** 따로 할 말이 없는 코드는 비운다. 명령이 아니거나 질문이 끝났다는 말은 워커가 읽는다. */
    static @Nullable String failed(Lang lang, ErrorCode code) {
        return switch (code) {
            case NOT_FOUND ->
                    switch (lang) {
                        case KO -> "그 사람을 방에서 찾지 못했어요.";
                        case EN -> "I couldn't find that player in the room.";
                        case JA -> "その人は部屋に見つかりませんでした。";
                        case ZH -> "在房间里没有找到那个人。";
                    };
            case FORBIDDEN ->
                    switch (lang) {
                        case KO -> "방 코드는 방장만 볼 수 있어요.";
                        case EN -> "Only the host can see the room code.";
                        case JA -> "部屋コードはホストだけが確認できます。";
                        case ZH -> "只有房主可以查看房间代码。";
                    };
            case CLIENT_UNAVAILABLE ->
                    switch (lang) {
                        case KO -> "화면 연결이 끊겨서 바꾸지 못했어요.";
                        case EN -> "Your screen is disconnected, so nothing changed.";
                        case JA -> "画面の接続が切れているため、変更できませんでした。";
                        case ZH -> "页面连接已断开，未能更改。";
                    };
            case RESULT_UNKNOWN ->
                    switch (lang) {
                        case KO -> "바뀌었는지 확인하지 못했어요. 화면을 봐 주세요.";
                        case EN -> "I couldn't confirm the change. Please check your screen.";
                        case JA -> "変更できたか確認できませんでした。画面を確認してください。";
                        case ZH -> "无法确认是否已更改，请查看页面。";
                    };
            case CONSENT_REQUIRED ->
                    switch (lang) {
                        case KO -> "AI 처리 안내가 바뀌었어요. 방에서 나갔다가 다시 동의해 주세요.";
                        case EN ->
                                "The AI notice has changed. Please leave the room and agree again.";
                        case JA -> "AI処理の案内が変わりました。部屋を出て、もう一度同意してください。";
                        case ZH -> "AI处理说明已更新，请离开房间后重新同意。";
                    };
            case AI_LIMIT_REACHED ->
                    switch (lang) {
                        case KO -> "오늘 쓸 수 있는 AI 횟수를 다 썼어요.";
                        case EN -> "You've used all of today's AI requests.";
                        case JA -> "今日使えるAIの回数を使い切りました。";
                        case ZH -> "今天的AI使用次数已用完。";
                    };
            case AI_FAILED ->
                    switch (lang) {
                        case KO -> "지금은 명령을 알아들을 수 없어요. 잠시 뒤에 다시 불러 주세요.";
                        case EN -> "I can't read commands right now. Please try again shortly.";
                        case JA -> "今はコマンドを処理できません。しばらくしてからもう一度呼んでください。";
                        case ZH -> "现在无法处理指令，请稍后再叫我。";
                    };
            default -> null;
        };
    }
}
