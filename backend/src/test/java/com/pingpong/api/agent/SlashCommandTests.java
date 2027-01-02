package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.agent.SlashCommand.Understood;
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
import com.pingpong.api.room.RoomParticipantResponse;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class SlashCommandTests {

    private static final List<RoomParticipantResponse> OTHERS =
            List.of(
                    new RoomParticipantResponse("p_2", 2, "Alex Kim", Lang.EN),
                    new RoomParticipantResponse("p_3", 3, "민재", Lang.KO),
                    new RoomParticipantResponse("p_4", 4, "민재", Lang.KO));

    private static SlashCommand.Read read(String text) {
        var players =
                VoiceCommandInterpreter.candidates(OTHERS, Map.of("p_2", List.of("찬영")), List.of());
        return SlashCommand.read(text, OTHERS, players);
    }

    private static Command understood(String text) {
        assertThat(read(text)).isInstanceOf(Understood.class);
        return ((Understood) read(text)).command();
    }

    private static PlayerCommand player(PlayerChange change, Integer number, boolean unsaid) {
        return new PlayerCommand(change, Optional.ofNullable(number), unsaid);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/음량 찬영 40",
                "/volume alex kim 40%",
                "/VOLUME 2 40",
                "/音量 2번 40",
                "／音量 2 ４０",
                " /음량  Alex  Kim  40 "
            })
    @DisplayName("어느 언어의 명령 이름이든, 번호·닉네임·별명 가운데 무엇으로 부르든 같은 사람의 음량을 정한다")
    void readsVolume(String text) {
        assertThat(understood(text))
                .isEqualTo(player(new VolumeChange(VolumeChange.Mode.SET, 40), 2, false));
    }

    @Test
    @DisplayName("이름이 없으면 말하지 않은 것으로, 모르거나 같은 이름이 둘이면 되물을 것으로 본다")
    void leavesUnclearPlayerOpen() {
        var mute = new MuteChange(true);

        assertThat(understood("/음소거")).isEqualTo(player(mute, null, true));
        assertThat(understood("/음소거 민재")).isEqualTo(player(mute, null, false));
        assertThat(understood("/음소거 지훈")).isEqualTo(player(mute, null, false));
        assertThat(understood("/음량 50"))
                .isEqualTo(player(new VolumeChange(VolumeChange.Mode.SET, 50), null, true));
    }

    @Test
    @DisplayName("원음은 사람이나 언어로 고른다")
    void readsOriginal() {
        assertThat(understood("/원음 영어")).isEqualTo(player(new OriginalChange(true), 2, false));
        assertThat(understood("/original-off Alex Kim"))
                .isEqualTo(player(new OriginalChange(false), 2, false));
        assertThat(understood("/원음 일본어")).isEqualTo(player(new OriginalChange(true), null, false));
    }

    @Test
    @DisplayName("나머지 명령의 값을 읽는다")
    void readsOtherCommands() {
        assertThat(understood("/코드")).isEqualTo(new InviteCodeCommand());
        assertThat(understood("/용어 눕혔다 = 기절")).isEqualTo(new TermCommand("눕혔다", "기절"));
        assertThat(understood("/방 배그 듀오")).isEqualTo(new CreateRoomCommand("배그 듀오"));
        assertThat(understood("/초대 미나")).isEqualTo(new InviteFriendCommand(Optional.of("미나")));
        assertThat(understood("/초대")).isEqualTo(new InviteFriendCommand(Optional.empty()));
        assertThat(understood("/언어")).isEqualTo(new ListenCommand(Optional.empty()));
    }

    @Test
    @DisplayName("방장의 명령은 한 사람이나 한 게임으로 정하지 못하면 비워 되묻게 한다")
    void readsHostCommands() {
        assertThat(understood("/내보내기 Alex Kim"))
                .isEqualTo(new RemoveCommand(Optional.of(2), false));
        assertThat(understood("/kick 3번")).isEqualTo(new RemoveCommand(Optional.of(3), false));
        assertThat(understood("/내보내기 민재")).isEqualTo(new RemoveCommand(Optional.empty(), false));
        assertThat(understood("/내보내기")).isEqualTo(new RemoveCommand(Optional.empty(), true));
        for (var game : List.of("발로", "발로란트", "VALORANT")) {
            assertThat(understood("/게임 " + game))
                    .isEqualTo(new ChangeGameCommand(Optional.of("valorant")));
        }
        assertThat(understood("/game Overwatch"))
                .isEqualTo(new ChangeGameCommand(Optional.of("overwatch2")));
        assertThat(understood("/게임 스타크래프트")).isEqualTo(new ChangeGameCommand(Optional.empty()));
    }

    @ParameterizedTest
    @CsvSource({"영어, EN", "Japanese, JA", "中文, ZH", "ko, KO"})
    @DisplayName("언어는 네 언어의 이름이나 코드로 적는다")
    void readsLanguage(String written, Lang lang) {
        assertThat(understood("/언어 " + written)).isEqualTo(new ListenCommand(Optional.of(lang)));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "/음량",
                "/음량 민재",
                "/음량 민재 201",
                "/용어 눕혔다",
                "/용어 = 기절",
                "/용어 눕혔다 =",
                "/언어 불어",
                "/방"
            })
    @DisplayName("값이 모자라거나 틀리면 쓰는 법을 알려 줄 수 있게 어느 명령인지 남긴다")
    void keepsCommandOfWrongForm(String text) {
        assertThat(read(text)).isInstanceOf(SlashCommand.WrongForm.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"/", "/ 음량 민재 40", "/음량을 민재 40", "/shrug", "//"})
    @DisplayName("이름표에 없는 말은 모르는 명령이다")
    void rejectsUnknown(String text) {
        assertThat(read(text)).isInstanceOf(SlashCommand.Unknown.class);
    }

    @Test
    @DisplayName("한 이름이 두 명령을 가리키지 않는다")
    void keepsNamesUnique() {
        assertThat(
                        Arrays.stream(SlashCommand.values())
                                .flatMap(it -> it.response().names().values().stream().distinct()))
                .doesNotHaveDuplicates();
    }
}
