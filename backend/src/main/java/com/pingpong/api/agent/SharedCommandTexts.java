package com.pingpong.api.agent;

import com.pingpong.api.common.Lang;
import com.pingpong.api.profile.UserResponse;
import java.util.List;
import java.util.stream.Collectors;

/** 방 만들기처럼 {@link SharedCommands} 가 하는 명령의 말. 명령한 언어로 답한다. */
final class SharedCommandTexts {

    private SharedCommandTexts() {}

    static String askGame(Lang lang) {
        return switch (lang) {
            case KO -> "어떤 게임을 할까요?";
            case EN -> "Which game will you play?";
            case JA -> "どのゲームをしますか？";
            case ZH -> "要玩哪个游戏？";
        };
    }

    static String confirmRoom(Lang lang, String name, boolean leaving) {
        var text =
                switch (lang) {
                    case KO -> leaving ? "지금 방에서 나가고 ‘%s’ 방을 새로 만들까요?" : "‘%s’ 방을 만들까요?";
                    case EN ->
                            leaving
                                    ? "Leave this room and create a new room, \"%s\"?"
                                    : "Create a room named \"%s\"?";
                    case JA -> leaving ? "今の部屋を出て、新しい部屋「%s」を作りますか？" : "部屋「%s」を作りますか？";
                    case ZH -> leaving ? "要离开当前房间并新建“%s”房间吗？" : "要创建“%s”房间吗？";
                };
        return text.formatted(name);
    }

    static String movingRoom(Lang lang) {
        return switch (lang) {
            case KO -> "새 방으로 옮길게요.";
            case EN -> "Moving to the new room.";
            case JA -> "新しい部屋に移動します。";
            case ZH -> "正在前往新房间。";
        };
    }

    static String askListenLang(Lang lang) {
        return switch (lang) {
            case KO -> "어떤 언어로 들려드릴까요?";
            case EN -> "Which language do you want to hear?";
            case JA -> "どの言語で聞きますか？";
            case ZH -> "想听哪种语言？";
        };
    }

    static String listenLangChanged(Lang lang, Lang listen) {
        var text =
                switch (lang) {
                    case KO -> "이제 %s로 들려드릴게요.";
                    case EN -> "You'll hear %s from now on.";
                    case JA -> "これから%sでお届けします。";
                    case ZH -> "现在起将用%s播放。";
                };
        return text.formatted(VoiceCommandTexts.languageName(lang, listen));
    }

    static String alreadyListening(Lang lang, Lang listen) {
        var text =
                switch (lang) {
                    case KO -> "이미 %s로 듣고 있어요.";
                    case EN -> "You are already listening in %s.";
                    case JA -> "すでに%sで聞いています。";
                    case ZH -> "现在已经在听%s。";
                };
        return text.formatted(VoiceCommandTexts.languageName(lang, listen));
    }

    static String inviteNotReady(Lang lang) {
        return switch (lang) {
            case KO -> "친구 초대는 아직 준비 중이에요.";
            case EN -> "Inviting friends isn't ready yet.";
            case JA -> "フレンドの招待はまだ準備中です。";
            case ZH -> "邀请好友功能还在准备中。";
        };
    }

    static String membersOnly(Lang lang) {
        return switch (lang) {
            case KO -> "로그인한 사람만 친구를 부를 수 있어요.";
            case EN -> "You need to log in to invite friends.";
            case JA -> "フレンドを招待するにはログインが必要です。";
            case ZH -> "登录后才能邀请好友。";
        };
    }

    static String noFriends(Lang lang) {
        return switch (lang) {
            case KO -> "아직 친구가 없어요.";
            case EN -> "You don't have any friends yet.";
            case JA -> "まだフレンドがいません。";
            case ZH -> "还没有好友。";
        };
    }

    static String askFriend(Lang lang) {
        return switch (lang) {
            case KO -> "누구를 초대할까요?";
            case EN -> "Who should I invite?";
            case JA -> "誰を招待しますか？";
            case ZH -> "要邀请谁？";
        };
    }

    /** 이름이 같은 친구도 가려낼 수 있게 식별번호를 함께 보여 준다. */
    static String list(Lang lang, List<Numbered<UserResponse>> friends) {
        return numbered(
                lang,
                friends.stream()
                        .map(it ->
                                new Numbered<>(
                                        it.number(),
                                        it.value().nickname() + "#" + it.value().tag()))
                        .toList());
    }

    /** 번호로 고를 수 있는 보기 */
    record Numbered<T>(int number, T value) {}

    static String numbered(Lang lang, List<Numbered<String>> choices) {
        var format =
                switch (lang) {
                    case KO -> "%d번 %s";
                    case EN -> "%d. %s";
                    case JA -> "%d番 %s";
                    case ZH -> "%d号 %s";
                };
        return choices.stream()
                .map(it -> format.formatted(it.number(), it.value()))
                .collect(Collectors.joining(", "));
    }

    static String confirmInvite(Lang lang, String nickname) {
        var text =
                switch (lang) {
                    case KO -> "%s 님에게 이 방 초대를 보낼까요?";
                    case EN -> "Send %s an invite to this room?";
                    case JA -> "%sさんにこの部屋の招待を送りますか？";
                    case ZH -> "要向%s发送这个房间的邀请吗？";
                };
        return text.formatted(nickname);
    }

    static String invited(Lang lang, String nickname) {
        var text =
                switch (lang) {
                    case KO -> "%s 님에게 초대를 보냈어요.";
                    case EN -> "Invite sent to %s.";
                    case JA -> "%sさんに招待を送りました。";
                    case ZH -> "已向%s发送邀请。";
                };
        return text.formatted(nickname);
    }

    static String alreadyHere(Lang lang, String nickname) {
        var text =
                switch (lang) {
                    case KO -> "%s 님은 이미 이 방에 있어요.";
                    case EN -> "%s is already in this room.";
                    case JA -> "%sさんはすでにこの部屋にいます。";
                    case ZH -> "%s已经在这个房间里了。";
                };
        return text.formatted(nickname);
    }

    static String inviteFailed(Lang lang) {
        return switch (lang) {
            case KO -> "지금은 그 친구에게 초대를 보낼 수 없어요.";
            case EN -> "I can't send an invite to that friend right now.";
            case JA -> "今はそのフレンドに招待を送れません。";
            case ZH -> "现在无法向该好友发送邀请。";
        };
    }

    static String hostOnly(Lang lang) {
        return switch (lang) {
            case KO -> "방장만 할 수 있어요.";
            case EN -> "Only the host can do that.";
            case JA -> "ホストだけができます。";
            case ZH -> "只有房主可以这样做。";
        };
    }

    static String askWhoToRemove(Lang lang) {
        return switch (lang) {
            case KO -> "누구를 내보낼까요?";
            case EN -> "Who should I remove?";
            case JA -> "誰を退出させますか？";
            case ZH -> "要移出谁？";
        };
    }

    /** 잘못 알아들은 이름을 눈치챌 수 있게 정한 사람의 이름을 다시 말한다. */
    static String confirmRemoval(Lang lang, String nickname) {
        var text =
                switch (lang) {
                    case KO -> "%s 님을 내보낼까요?";
                    case EN -> "Remove %s from the room?";
                    case JA -> "%sさんを退出させますか？";
                    case ZH -> "要将%s移出房间吗？";
                };
        return text.formatted(nickname);
    }

    static String removed(Lang lang, String nickname) {
        var text =
                switch (lang) {
                    case KO -> "%s 님을 내보냈어요.";
                    case EN -> "Removed %s from the room.";
                    case JA -> "%sさんを退出させました。";
                    case ZH -> "已将%s移出房间。";
                };
        return text.formatted(nickname);
    }

    static String alreadyLeft(Lang lang, String nickname) {
        var text =
                switch (lang) {
                    case KO -> "%s 님은 이미 방에서 나갔어요.";
                    case EN -> "%s has already left the room.";
                    case JA -> "%sさんはすでに退出しています。";
                    case ZH -> "%s已经离开房间了。";
                };
        return text.formatted(nickname);
    }

    /** 게임 이름은 모두 받침 없이 끝난다. */
    static String confirmGame(Lang lang, String game) {
        var text =
                switch (lang) {
                    case KO -> "게임을 %s로 바꿀까요?";
                    case EN -> "Switch the game to %s?";
                    case JA -> "ゲームを%sに変えますか？";
                    case ZH -> "要把游戏换成%s吗？";
                };
        return text.formatted(game);
    }

    static String gameChanged(Lang lang, String game) {
        var text =
                switch (lang) {
                    case KO -> "게임을 %s로 바꿨어요.";
                    case EN -> "The game is now %s.";
                    case JA -> "ゲームを%sに変えました。";
                    case ZH -> "已把游戏换成%s。";
                };
        return text.formatted(game);
    }

    static String alreadyPlaying(Lang lang, String game) {
        var text =
                switch (lang) {
                    case KO -> "이 방의 게임은 이미 %s예요.";
                    case EN -> "This room is already set to %s.";
                    case JA -> "この部屋のゲームはすでに%sです。";
                    case ZH -> "这个房间的游戏已经是%s了。";
                };
        return text.formatted(game);
    }

    static String unknownCommand(Lang lang) {
        return switch (lang) {
            case KO -> "그런 명령은 없어요.";
            case EN -> "There is no such command.";
            case JA -> "そのようなコマンドはありません。";
            case ZH -> "没有这个指令。";
        };
    }

    /** 말로 낸 명령은 워커가 정해 둔 말로 알리므로 글로 낸 명령에만 쓴다. */
    static String notUnderstood(Lang lang) {
        return switch (lang) {
            case KO -> "할 수 있는 명령을 찾지 못했어요. ‘/’를 적으면 명령이 나와요.";
            case EN -> "I couldn't find a matching command. Type \"/\" to see them.";
            case JA -> "合うコマンドが見つかりませんでした。「/」で一覧が出ます。";
            case ZH -> "没有找到对应的指令，输入“/”可查看列表。";
        };
    }

    static String wrongForm(Lang lang, String form) {
        var text =
                switch (lang) {
                    case KO -> "이렇게 적어 주세요: %s";
                    case EN -> "Write it like this: %s";
                    case JA -> "このように書いてください: %s";
                    case ZH -> "请这样写：%s";
                };
        return text.formatted(form);
    }

    static String roomOnly(Lang lang) {
        return switch (lang) {
            case KO -> "방에 들어간 뒤에 쓸 수 있어요.";
            case EN -> "You can use this after joining a room.";
            case JA -> "部屋に入ってから使えます。";
            case ZH -> "进入房间后才能使用。";
        };
    }

    static String tooLate(Lang lang) {
        return switch (lang) {
            case KO -> "답할 시간이 지났어요. 다시 적어 주세요.";
            case EN -> "Time ran out. Please try again.";
            case JA -> "回答の時間が過ぎました。もう一度書いてください。";
            case ZH -> "已超过回答时间，请重新输入。";
        };
    }
}
