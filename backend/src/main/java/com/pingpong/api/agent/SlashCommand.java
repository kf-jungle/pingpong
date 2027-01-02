package com.pingpong.api.agent;

import com.pingpong.api.agent.VoiceCommandInterpreter.ChangeGameCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.Command;
import com.pingpong.api.agent.VoiceCommandInterpreter.CreateRoomCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.InviteCodeCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.InviteFriendCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.ListenCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.PlayerCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.RemoveCommand;
import com.pingpong.api.agent.VoiceCommandInterpreter.TermCommand;
import com.pingpong.api.common.Lang;
import com.pingpong.api.game.Games;
import com.pingpong.api.room.RoomParticipantResponse;
import java.text.Normalizer;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * 슬래시 명령의 이름표와 읽는 규칙. AI 를 부르지 않는다.
 *
 * <p>화면의 {@code /} 목록도 이 표로 그린다. 어느 언어의 이름을 적어도 같은 명령이다.
 */
enum SlashCommand {
    VOLUME(
            "set_volume",
            words("음량", "volume", "音量", "音量"),
            words("이름 0~200", "name 0-200", "名前 0~200", "名字 0~200"),
            true),
    MUTE("set_muted", words("음소거", "mute", "ミュート", "静音"), Usage.NAME, true),
    UNMUTE("set_muted", words("음소거해제", "unmute", "ミュート解除", "取消静音"), Usage.NAME, true),
    ORIGINAL_ON(
            "set_original_audio",
            words("원음", "original", "原音", "原声"),
            Usage.NAME_OR_LANGUAGE,
            true),
    ORIGINAL_OFF(
            "set_original_audio",
            words("원음끄기", "original-off", "原音オフ", "关闭原声"),
            Usage.NAME_OR_LANGUAGE,
            true),
    LISTEN(
            "set_listen_lang",
            words("언어", "language", "言語", "语言"),
            words("영어", "English", "英語", "英语"),
            true),
    CODE("get_invite_code", words("코드", "code", "コード", "代码"), null, true),
    TERM(
            "upsert_room_glossary",
            words("용어", "term", "用語", "用语"),
            words("말 = 뜻", "word = meaning", "言葉 = 意味", "词 = 意思"),
            true),
    ROOM(
            "create_room",
            words("방", "room", "部屋", "房间"),
            words("배그 듀오", "PUBG duo", "PUBG デュオ", "PUBG 双排"),
            false),
    INVITE("invite_friend", words("초대", "invite", "招待", "邀请"), Usage.NAME, true),
    KICK("remove_participant", words("내보내기", "kick", "キック", "踢出"), Usage.NAME, true),
    GAME(
            "change_game",
            words("게임", "game", "ゲーム", "游戏"),
            words("발로란트", "Valorant", "Valorant", "Valorant"),
            true);

    /** 여러 명령이 함께 쓰는, 이름 뒤에 적는 값의 예 */
    private static final class Usage {
        private static final Map<Lang, String> NAME = words("이름", "name", "名前", "名字");
        private static final Map<Lang, String> NAME_OR_LANGUAGE =
                words("이름이나 언어", "name or language", "名前か言語", "名字或语言");
    }

    /** 읽은 결과 */
    sealed interface Read {}

    record Understood(Command command) implements Read {}

    /** 아는 명령이지만 뒤에 적은 값이 모자라거나 틀렸다. */
    record WrongForm(SlashCommand slash) implements Read {}

    record Unknown() implements Read {}

    private static final Pattern VOLUME_FORM = Pattern.compile("(?:(.*\\S)\\s+)?([0-9]{1,3})%?");
    private static final int MAX_LEVEL = 200;

    private final String command;
    private final Map<Lang, String> names;
    private final @Nullable Map<Lang, String> usage;
    private final boolean inRoomOnly;

    SlashCommand(
            String command,
            Map<Lang, String> names,
            @Nullable Map<Lang, String> usage,
            boolean inRoomOnly) {
        this.command = command;
        this.names = names;
        this.usage = usage;
        this.inRoomOnly = inRoomOnly;
    }

    private static Map<Lang, String> words(String ko, String en, String ja, String zh) {
        var words = new EnumMap<Lang, String>(Lang.class);
        words.put(Lang.KO, ko);
        words.put(Lang.EN, en);
        words.put(Lang.JA, ja);
        words.put(Lang.ZH, zh);
        return words;
    }

    static boolean matches(String text) {
        // 일본어 자판은 전각 빗금을 적는다.
        return text.strip().startsWith("/") || text.strip().startsWith("／");
    }

    /** 화면에 보여 줄 쓰는 법. 예: {@code /음량 이름 0~200} */
    String form(Lang lang) {
        return "/" + names.get(lang) + (usage == null ? "" : " " + usage.get(lang));
    }

    boolean inRoomOnly() {
        return inRoomOnly;
    }

    /** 방장이 아닌 사람의 목록에서는 감춘다. 할 수 있는지는 실행할 때 다시 확인한다. */
    private boolean hostOnly() {
        return this == CODE || this == KICK || this == GAME;
    }

    SlashCommandResponse response() {
        return new SlashCommandResponse(command, names, usage, inRoomOnly, hostOnly());
    }

    /**
     * @param others 명령한 사람을 뺀 방의 참여자. 방 밖이면 비어 있다.
     * @param players 그 사람들을 고를 수 있는 번호와 이름
     */
    static Read read(
            String text,
            List<RoomParticipantResponse> others,
            List<VoiceAnswer.Candidate> players) {
        var parts = text.strip().substring(1).split("(?U)\\s+", 2);
        var name = simplify(parts[0]);
        var rest = parts.length == 1 ? "" : parts[1].strip();
        for (var slash : values()) {
            if (slash.names.values().stream().anyMatch(it -> simplify(it).equals(name))) {
                return slash.parse(rest, others, players)
                        .<Read>map(Understood::new)
                        .orElseGet(() -> new WrongForm(slash));
            }
        }
        return new Unknown();
    }

    private static String simplify(String name) {
        return Normalizer.normalize(name, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
    }

    private Optional<Command> parse(
            String rest,
            List<RoomParticipantResponse> others,
            List<VoiceAnswer.Candidate> players) {
        return switch (this) {
            case VOLUME -> {
                var form = VOLUME_FORM.matcher(Normalizer.normalize(rest, Normalizer.Form.NFKC));
                if (!form.matches()) yield Optional.empty();
                int level = Integer.parseInt(form.group(2));
                if (level > MAX_LEVEL) yield Optional.empty();
                var name = form.group(1) == null ? "" : form.group(1);
                yield Optional.of(
                        player(new VolumeChange(VolumeChange.Mode.SET, level), name, players));
            }
            case MUTE -> Optional.of(player(new MuteChange(true), rest, players));
            case UNMUTE -> Optional.of(player(new MuteChange(false), rest, players));
            case ORIGINAL_ON -> Optional.of(original(true, rest, others, players));
            case ORIGINAL_OFF -> Optional.of(original(false, rest, others, players));
            case LISTEN -> {
                var lang = VoiceCommandTexts.findLanguage(rest);
                yield rest.isEmpty() || lang.isPresent()
                        ? Optional.of(new ListenCommand(lang))
                        : Optional.empty();
            }
            case CODE -> Optional.of(new InviteCodeCommand());
            case TERM -> {
                var sides = rest.split("=", 2);
                yield sides.length < 2 || sides[0].isBlank() || sides[1].isBlank()
                        ? Optional.empty()
                        : Optional.of(new TermCommand(sides[0].strip(), sides[1].strip()));
            }
            case ROOM ->
                    rest.isEmpty() ? Optional.empty() : Optional.of(new CreateRoomCommand(rest));
            case KICK -> Optional.of(new RemoveCommand(pick(rest, players), rest.isEmpty()));
            case GAME -> Optional.of(new ChangeGameCommand(game(rest)));
            case INVITE ->
                    Optional.of(
                            new InviteFriendCommand(Optional.of(rest).filter(it -> !it.isEmpty())));
        };
    }

    /** 원음은 언어마다 켜므로 언어를 적으면 그 언어를 쓰는 사람 아무나 대상으로 삼으면 된다. */
    private static Command original(
            boolean on,
            String rest,
            List<RoomParticipantResponse> others,
            List<VoiceAnswer.Candidate> players) {
        var change = new OriginalChange(on);
        return VoiceCommandTexts.findLanguage(rest)
                .<Command>map(lang ->
                        new PlayerCommand(
                                change,
                                others.stream()
                                        .filter(it -> it.speakLang() == lang)
                                        .map(RoomParticipantResponse::number)
                                        .findFirst(),
                                false))
                .orElseGet(() -> player(change, rest, players));
    }

    /** 한 사람으로 정하지 못하면 비워 되묻게 한다. */
    private static PlayerCommand player(
            PlayerChange change, String name, List<VoiceAnswer.Candidate> players) {
        return new PlayerCommand(change, pick(name, players), name.isEmpty());
    }

    private static Optional<String> game(String name) {
        return Games.choices().stream()
                .filter(it -> it.names().stream().anyMatch(name::equalsIgnoreCase))
                .map(Games.Choice::game)
                .findFirst();
    }

    private static Optional<Integer> pick(String name, List<VoiceAnswer.Candidate> players) {
        return VoiceAnswer.read(name, players) instanceof VoiceAnswer.Picked(var numbers)
                        && numbers.size() == 1
                ? Optional.of(numbers.getFirst())
                : Optional.empty();
    }
}
