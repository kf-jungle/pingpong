package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.Visibility;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.consent.Consents;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.ObjectMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EntryConsentTests {
    @Autowired ObjectMapper mapper;

    @Test
    @DisplayName("샘플 미동의 초대 요청은 기본 음성으로 입장 검증을 통과한다")
    void defaultVoice() {
        var request =
                mapper.readValue(
                        Path.of("../contracts/room.invite.default-voice.request.json").toFile(),
                        JoinByInviteRequest.class);
        assertThat(request.noticeVersion()).isEqualTo(PartyRoomService.NOTICE_VERSION);
        assertThat(request.termsAccepted()).isTrue();
        assertThat(request.consents().voiceSample()).isFalse();
        request.consents().requireAiProcessing();
        assertThat(request.voiceSampleId()).isNull();
    }

    @Test
    @DisplayName("선택 동의만으로 음성 처리 동의를 대신할 수 없다")
    void requiredConsent() {
        assertThatThrownBy(() -> new Consents(false, true, true).requireAiProcessing())
                .isInstanceOf(ApiException.class);
    }

    @Test
    @DisplayName("샘플 미동의 시 모든 입장 요청에서 이전 샘플 ID를 무시한다")
    void ignorePreviousSample() {
        var consent = new Consents(true, false, false);
        var invite =
                new JoinByInviteRequest(
                        Lang.KO,
                        Lang.EN,
                        consent,
                        "old",
                        "손님",
                        null,
                        PartyRoomService.NOTICE_VERSION,
                        true);
        var join = new JoinRoomRequest(Lang.KO, Lang.EN, consent, "old");
        var create =
                new CreateRoomRequest(
                        Lang.KO,
                        Lang.EN,
                        consent,
                        "old",
                        "방",
                        "pubg",
                        null,
                        4,
                        Visibility.PUBLIC,
                        "손님",
                        null,
                        PartyRoomService.NOTICE_VERSION,
                        true);
        assertThat(invite.voiceSampleId()).isNull();
        assertThat(join.voiceSampleId()).isNull();
        assertThat(create.voiceSampleId()).isNull();
    }

    @Test
    @DisplayName("샘플 동의 시 전달된 ID를 유지하고 AI 처리 동의는 별도로 검사한다")
    void sampleDoesNotReplaceAiConsent() {
        var consent = new Consents(true, true, false);
        assertThat(new JoinRoomRequest(Lang.KO, Lang.EN, consent, "vs1").voiceSampleId())
                .isEqualTo("vs1");
        assertThat(new JoinRoomRequest(Lang.KO, Lang.EN, consent, null).voiceSampleId()).isNull();
        assertThatThrownBy(() -> new Consents(false, true, false).requireAiProcessing())
                .isInstanceOf(ApiException.class);
    }
}
