package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.pingpong.api.TestcontainersConfiguration;
import java.util.HashMap;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import tools.jackson.databind.json.JsonMapper;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class RoomGlossarySnapshotsTests {

    @Autowired RoomGlossarySnapshots snapshots;
    @Autowired StringRedisTemplate redis;
    @Autowired JsonMapper json;
    @Autowired DefaultTerms defaultTerms;

    @AfterEach
    void cleanUp() {
        redis.delete(
                Set.of(
                        "room:r_1:glossary:v1",
                        "room:r_1:glossary:v2",
                        "room:r_1:state",
                        "room:r_10:glossary:v1"));
    }

    @Test
    @DisplayName("용어가 없는 게임이어도 빈 용어집을 저장하고 그 번호를 돌려준다")
    void savesEmptyGlossary() {
        var version = snapshots.createForNewRoom("r_1", "unknown_game", null);

        assertThat(version).isEqualTo(1);
        assertThat(json.readTree(redis.opsForValue().get("room:r_1:glossary:v1")))
                .isEqualTo(json.readTree("{\"glossary_version\": 1, \"terms\": []}"));
    }

    @Test
    @DisplayName("배틀그라운드 방을 만들면 공통부터 맵까지 합친 용어를 첫 버전에 저장한다")
    void savesMergedDefaultTerms() {
        snapshots.createForNewRoom("r_1", "pubg", "erangel");
        snapshots.createForNewRoom("r_10", "pubg", null);

        var terms =
                json.readTree(redis.opsForValue().get("room:r_1:glossary:v1")).required("terms");
        var layers = new HashMap<String, String>();
        for (var term : terms) {
            // 워커는 모르는 필드가 하나라도 있으면 용어집 전체를 읽지 못한다.
            assertThat(term.propertyNames())
                    .containsExactlyInAnyOrder(
                            "term_id", "layer", "source_text", "source_lang", "translations");
            layers.put(
                    term.required("source_text").stringValue(),
                    term.required("layer").stringValue());
        }
        assertThat(layers)
                .containsEntry("개피", "COMMON")
                .containsEntry("연막", "GENRE")
                .containsEntry("자기장", "MECHANIC")
                .containsEntry("3렙", "GAME")
                .containsEntry("포친키", "MAP");
        assertThat(redis.opsForValue().get("room:r_10:glossary:v1"))
                .as("맵을 고르지 않은 방에도 지명을 넣는다")
                .contains("자기장")
                .contains("포친키");
    }

    @Test
    @DisplayName("저장하지 못하면 번호를 돌려주지 않고 예외를 내 방 생성도 실패하게 한다")
    void failsWhenRedisIsDown() {
        var brokenRedis = mock(StringRedisTemplate.class);
        when(brokenRedis.opsForValue()).thenThrow(new RedisConnectionFailureException("연결 실패"));

        assertThatThrownBy(() ->
                        new RoomGlossarySnapshots(brokenRedis, json, defaultTerms)
                                .createForNewRoom("r_1", "pubg", null))
                .isInstanceOf(RedisConnectionFailureException.class);
    }

    @Test
    @DisplayName("그 방의 모든 버전만 지우고 방 상태와 다른 방의 용어집은 남긴다")
    void deletesOnlyThatRoomsGlossaries() {
        snapshots.createForNewRoom("r_1", "pubg", "erangel");
        redis.opsForValue().set("room:r_1:glossary:v2", "{}");
        redis.opsForValue().set("room:r_1:state", "{}");
        snapshots.createForNewRoom("r_10", "pubg", null);

        snapshots.deleteAll("r_1");

        assertThat(redis.hasKey("room:r_1:glossary:v1")).isFalse();
        assertThat(redis.hasKey("room:r_1:glossary:v2")).isFalse();
        assertThat(redis.hasKey("room:r_1:state")).isTrue();
        assertThat(redis.hasKey("room:r_10:glossary:v1")).isTrue();
    }

    @Test
    @DisplayName("용어집이 없는 방을 지워도 오류가 나지 않는다")
    void ignoresRoomWithoutGlossary() {
        assertThatCode(() -> snapshots.deleteAll("r_missing")).doesNotThrowAnyException();
    }
}
