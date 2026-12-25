package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;

import com.pingpong.api.TestcontainersConfiguration;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class RoomSnapshotContractTests {
    @Autowired StringRedisTemplate redis;
    @Autowired JsonMapper json;

    @Test
    @DisplayName("방 상태 예시에서 참여자별 기본 음성과 같은 버전의 Redis 용어집을 찾는다")
    void resolvesPublishedGlossaryAndParticipantVoices() throws IOException {
        var examples = Path.of("../contracts/redis");
        var values = redis.opsForValue();
        // 워커가 새 상태를 읽는 즉시 용어집을 찾을 수 있도록 먼저 저장한다.
        values.set("room:r_7:glossary:v1", Files.readString(examples.resolve("glossary.json")));
        values.set("room:r_7:state", Files.readString(examples.resolve("state.json")));

        var state = json.readTree(values.get("room:r_7:state"));
        var roomId = state.required("room_id").stringValue();
        assertThat(roomId).isEqualTo("r_7");
        assertThat(state.required("version").intValue()).isEqualTo(2);
        var participants = state.required("participants");
        var numbers = new ArrayList<Integer>();
        for (var participant : participants) {
            var number = participant.required("number").intValue();
            numbers.add(number);
            assertThat(participant.required("participant_id").stringValue())
                    .isEqualTo("p_" + number);
            assertThat(participant.required("default_voice_id").stringValue())
                    .isEqualTo("default_0" + number);
        }
        assertThat(numbers).containsExactlyInAnyOrder(1, 2);

        var version = state.required("glossary_version").intValue();
        assertThat(version).isEqualTo(1);
        var glossary = json.readTree(values.get("room:" + roomId + ":glossary:v" + version));
        assertThat(glossary.required("glossary_version").intValue()).isEqualTo(version);
        assertThat(glossary.required("terms").get(0).required("term_id").stringValue())
                .isEqualTo("t_1");
    }
}
