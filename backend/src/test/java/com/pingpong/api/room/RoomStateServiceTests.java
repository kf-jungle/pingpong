package com.pingpong.api.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import com.pingpong.api.TestcontainersConfiguration;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class RoomStateServiceTests {
    private static final String ROOM = "state_test";
    private static final String STATE = "room:state_test:state";
    private static final String GLOSSARY = "room:state_test:glossary:v";

    @Autowired RoomStateService service;
    @Autowired StringRedisTemplate redis;
    @Autowired JdbcTemplate db;
    @Autowired TransactionTemplate tx;
    @Autowired JsonMapper json;

    @AfterEach
    void cleanUp() {
        db.update("DELETE FROM room_terms WHERE room_id = ?", ROOM);
        db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
        db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
        redis.delete(List.of(STATE, GLOSSARY + 1, GLOSSARY + 2, GLOSSARY + 3));
    }

    private void create() {
        db.update(
                "INSERT INTO rooms(room_id, name, game, capacity, visibility) VALUES (?, '테스트', 'pubg', 2, 'private')",
                ROOM);
        service.onRoomCreated(ROOM, "pubg", null);
        join(1);
    }

    private void join(int number) {
        join(number, "state_p" + number);
    }

    private void join(int number, String participantId) {
        db.queryForObject(
                "SELECT room_id FROM rooms WHERE room_id = ? FOR UPDATE", String.class, ROOM);
        db.update(
                """
                INSERT INTO participants(participant_id, room_id, guest_id, number, nickname,
                   is_host, speak_lang, listen_lang, interpretation_on, voice_clone_on,
                   transcript_consent, ai_processing_consent, voice_sample_consent)
                VALUES (?, ?, ?, ?, ?, ?, 'ko', 'en', true, false, false, true, false)
                """,
                participantId,
                ROOM,
                "state_g" + number,
                number,
                "참여자" + number,
                number == 1);
        service.onParticipantJoined(ROOM, participantId);
    }

    @Test
    @DisplayName("Redis 방 상태에 기본 목소리 네 개를 순환해 저장한다")
    void rotatesDefaultVoices() {
        tx.executeWithoutResult(status -> {
            create();
            db.update("UPDATE rooms SET capacity = 10 WHERE room_id = ?", ROOM);
        });
        for (int number = 2; number <= 10; number++) {
            int next = number;
            tx.executeWithoutResult(status -> join(next));
        }
        var participants = state().required("participants");
        assertThat(participants.size()).isEqualTo(10);
        assertThat(participants.get(4).required("default_voice_id").asString())
                .isEqualTo("default_01");
        assertThat(participants.get(5).required("default_voice_id").asString())
                .isEqualTo("default_02");
        assertThat(participants.get(9).required("default_voice_id").asString())
                .isEqualTo("default_02");
    }

    private JsonNode state() {
        return json.readTree(redis.opsForValue().get(STATE));
    }

    // 이전 구현에서 롤백 직후 Redis에 남을 수 있었던 참여자를 재현한다.
    private void injectRolledBackParticipant(String participantId) {
        var stale = (ObjectNode) state();
        stale.withArrayProperty("participants")
                .addObject()
                .put("participant_id", participantId)
                .put("number", 2);
        redis.opsForValue().set(STATE, json.writeValueAsString(stale));
    }

    private void addGlossary(int version) {
        redis.opsForValue()
                .set(
                        GLOSSARY + version,
                        """
                        {"glossary_version":%d,"terms":[]}
                        """
                                .formatted(version));
    }

    @Test
    @DisplayName("입장과 용어집 갱신, 마지막 퇴장을 확정한 뒤에만 방 버전과 같은 알림을 보낸다")
    void publishesCommittedChanges() throws Exception {
        var events = new LinkedBlockingQueue<JsonNode>();
        var listener = new RedisMessageListenerContainer();
        listener.setConnectionFactory(redis.getRequiredConnectionFactory());
        listener.addMessageListener(
                (message, pattern) -> events.add(json.readTree(message.getBody())),
                new ChannelTopic("room:" + ROOM));
        listener.afterPropertiesSet();
        listener.start();
        try {
            tx.executeWithoutResult(status -> {
                create();
                assertThat(redis.hasKey(GLOSSARY + 1)).isTrue();
                assertThat(redis.hasKey(STATE)).isFalse();
                assertThat(events).isEmpty();
            });
            assertThat(state().required("glossary_version").intValue()).isOne();
            assertThat(state().required("map").isNull()).isTrue();
            JsonNode first = events.poll(3, TimeUnit.SECONDS);
            assertThat(first.required("type").asString()).isEqualTo("participant.joined");
            assertThat(first.required("version").intValue()).isOne();
            assertThat(first.required("data")).isEqualTo(state().required("participants").get(0));
            assertThat(first.required("data").required("default_voice_id").asString())
                    .isEqualTo("default_01");
            assertThat(first.required("data").required("voice_sample_id").isNull()).isTrue();

            tx.executeWithoutResult(status -> {
                join(2);
                status.setRollbackOnly();
            });
            var prior = state();
            assertThat(prior.required("participants").size()).isOne();
            addGlossary(2);
            service.updateGlossaryVersion(ROOM, 2);
            assertThat(events.poll(3, TimeUnit.SECONDS))
                    .isEqualTo(
                            json.readTree(
                                    """
                                    {"type":"glossary.updated","version":2,"data":{"glossary_version":2}}
                                    """));
            assertThat(state().required("participants")).isEqualTo(prior.required("participants"));

            tx.executeWithoutResult(status -> {
                db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
                db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
                service.onParticipantLeft(ROOM, true);
                assertThat(redis.hasKey(STATE)).isTrue();
                assertThat(events).isEmpty();
            });
            var last = events.poll(3, TimeUnit.SECONDS);
            assertThat(last.required("type").asString()).isEqualTo("participant.left");
            assertThat(last.required("version").intValue()).isEqualTo(3);
            assertThat(last.required("data")).isEqualTo(first.required("data"));
            assertThat(redis.hasKey(STATE)).isFalse();
            assertThat(redis.hasKey(GLOSSARY + 1)).isFalse();
            assertThat(redis.hasKey(GLOSSARY + 2)).isFalse();
        } finally {
            listener.destroy();
        }
    }

    @Test
    @DisplayName("워커는 입장 확정 전에는 기존 참여자만 보고 취소된 참여자는 한 번도 보지 않는다")
    void exposesParticipantsOnlyAfterCommit() {
        tx.executeWithoutResult(status -> create());
        var before = state();
        tx.executeWithoutResult(status -> {
            join(2, "cancelled");
            assertThat(state()).isEqualTo(before);
            status.setRollbackOnly();
        });
        assertThat(state()).isEqualTo(before);
        tx.executeWithoutResult(status -> {
            join(2);
            assertThat(state()).isEqualTo(before);
        });
        var committed = state();
        assertThat(committed.required("version").intValue()).isEqualTo(2);
        var members = committed.required("participants");
        assertThat(members.size()).isEqualTo(2);
        assertThat(members.get(0)).isEqualTo(before.required("participants").get(0));
        assertThat(members.get(1).required("participant_id").asString()).isEqualTo("state_p2");
    }

    @Test
    @DisplayName("방 상태가 없으면 다음 입장 확정 시 방장과 참여자를 복원하고 미확정 용어집은 쓰지 않는다")
    void recoversMissingStateOnJoin() {
        tx.executeWithoutResult(status -> create());
        addGlossary(2);
        redis.delete(STATE);
        tx.executeWithoutResult(status -> {
            join(2);
            assertThat(redis.hasKey(STATE)).isFalse();
        });
        var snapshot = state();
        assertThat(snapshot.required("room_id").asString()).isEqualTo(ROOM);
        assertThat(snapshot.required("game").asString()).isEqualTo("pubg");
        assertThat(snapshot.required("map").isNull()).isTrue();
        assertThat(snapshot.required("glossary_version").intValue()).isOne();
        assertThat(snapshot.required("participants"))
                .extracting(member -> member.required("participant_id").asString())
                .containsExactlyInAnyOrder("state_p1", "state_p2");
    }

    private void addTerm(String game, String word) {
        db.update(
                """
                INSERT INTO room_terms (room_id, created_by, game, source_text, source_lang, translations)
                VALUES (?, 'state_p1', ?, ?, 'ko', '{"en":"test"}')
                """,
                ROOM,
                game,
                word);
    }

    private List<String> glossaryWords() {
        return json.readTree(redis.opsForValue().get(GLOSSARY + 1))
                .required("terms")
                .valueStream()
                .map(term -> term.required("source_text").asString())
                .toList();
    }

    @Test
    @DisplayName("게임을 바꾼 방의 상태가 사라지면 지금 게임의 기본 용어와 방 용어로 복원한다")
    void recoversGlossaryOfCurrentGame() {
        tx.executeWithoutResult(status -> create());
        var first = glossaryWords();
        assertThat(first).contains("확킬");
        addTerm("pubg", "앞 게임 말");
        addTerm("valorant", "지금 게임 말");
        addTerm(null, "모든 게임 말");
        db.update("UPDATE rooms SET game = 'valorant' WHERE room_id = ?", ROOM);
        redis.delete(STATE);

        tx.executeWithoutResult(status -> {
            join(2);
            // 입장이 취소될 수 있으므로 확정하기 전에는 용어집도 그대로 둔다.
            assertThat(glossaryWords()).isEqualTo(first);
        });

        assertThat(state().required("game").asString()).isEqualTo("valorant");
        assertThat(state().required("glossary_version").intValue()).isOne();
        assertThat(glossaryWords()).contains("지금 게임 말", "모든 게임 말").doesNotContain("앞 게임 말", "확킬");
    }

    @Test
    @DisplayName("방 상태와 용어집이 모두 사라져도 다음 입장을 막지 않고 둘 다 복원한다")
    void recoversWhenGlossaryIsAlsoGone() {
        tx.executeWithoutResult(status -> create());
        var first = glossaryWords();
        redis.delete(List.of(STATE, GLOSSARY + 1));

        tx.executeWithoutResult(status -> join(2));

        assertThat(state().required("participants").size()).isEqualTo(2);
        assertThat(glossaryWords()).isEqualTo(first);
    }

    @Test
    @DisplayName("방 상태가 없어도 용어집 변경을 확정하면 참여자와 지정한 버전을 공개한다")
    void recoversMissingStateOnGlossaryChange() {
        tx.executeWithoutResult(status -> create());
        addGlossary(2);
        redis.delete(STATE);
        service.updateGlossaryVersion(ROOM, 2);
        var snapshot = state();
        assertThat(snapshot.required("glossary_version").intValue()).isEqualTo(2);
        assertThat(snapshot.required("participants"))
                .extracting(member -> member.required("participant_id").asString())
                .containsExactly("state_p1");
    }

    private void failPublication(Runnable change) {
        tx.executeWithoutResult(status -> {
            change.run();
            // 테스트 방에만 다른 타입을 넣어 커밋 직후 동기 재시도까지 모두 실패시킨다.
            TransactionSynchronizationManager.registerSynchronization(
                    new TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            redis.delete(STATE);
                            redis.opsForList().rightPush(STATE, "unavailable");
                        }
                    });
        });
        assertThat(redis.opsForList().size(STATE)).isEqualTo(1L);
    }

    @Test
    @DisplayName("방 생성과 추가 입장의 공개가 실패해도 Redis 복구 후 사용자 요청 없이 상태가 동기화된다")
    void republishesCommittedParticipantsAfterRedisRecovery() {
        failPublication(this::create);
        redis.delete(STATE);
        await().atMost(5, TimeUnit.SECONDS).until(() -> redis.hasKey(STATE));
        var before = state();
        assertThat(before.required("participants"))
                .extracting(member -> member.required("participant_id").asString())
                .containsExactly("state_p1");

        failPublication(() -> join(2));
        redis.opsForValue().set(STATE, json.writeValueAsString(before));
        await().atMost(5, TimeUnit.SECONDS)
                .untilAsserted(() ->
                        assertThat(state().required("participants"))
                                .extracting(member -> member.required("participant_id").asString())
                                .containsExactlyInAnyOrder("state_p1", "state_p2"));
    }

    @Test
    @DisplayName("입장 공개를 다시 시도하는 사이 방 상태를 복구해도 앞 게임의 용어집 번호로 돌아가지 않는다")
    void keepsRestoredGlossaryWhenRetryingJoin() {
        tx.executeWithoutResult(status -> create());
        addGlossary(2);
        service.updateGlossaryVersion(ROOM, 2);
        failPublication(() -> join(2));
        db.update("UPDATE rooms SET game = 'valorant' WHERE room_id = ?", ROOM);
        redis.delete(STATE);

        await().atMost(5, TimeUnit.SECONDS).until(() -> redis.hasKey(STATE));
        assertThat(state().required("game").asString()).isEqualTo("valorant");
        assertThat(state().required("glossary_version").intValue()).isOne();
    }

    @Test
    @DisplayName("방 종료 시 상태 삭제가 실패하면 용어집을 남겨 두고 복구 뒤 둘 다 정리한다")
    void cleansGlossaryOnlyAfterStateDeletion() {
        tx.executeWithoutResult(status -> create());
        var before = state();
        failPublication(() -> {
            db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
            db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
            service.onParticipantLeft(ROOM, true);
        });
        assertThat(redis.hasKey(GLOSSARY + 1)).isTrue();
        redis.opsForValue().set(STATE, json.writeValueAsString(before));
        await().atMost(5, TimeUnit.SECONDS).until(() -> !redis.hasKey(GLOSSARY + 1));
        assertThat(redis.hasKey(STATE)).isFalse();
    }

    @Test
    @DisplayName("두 번째 입장 공개가 세 번째보다 늦어져도 확정된 참여자가 한 번씩만 남는다")
    void retainsBothParticipantsWhenCallbacksRunInReverse() {
        tx.executeWithoutResult(status -> create());
        db.update("UPDATE rooms SET capacity = 3 WHERE room_id = ?", ROOM);
        tx.executeWithoutResult(status -> {
            // 먼저 등록한 콜백에서 다음 입장까지 마치고 나서 두 번째 입장 공개를 재개한다.
            TransactionSynchronizationManager.registerSynchronization(
                    new TransactionSynchronization() {
                        @Override
                        public void afterCommit() {
                            CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> join(3)))
                                    .orTimeout(10, TimeUnit.SECONDS)
                                    .join();
                        }
                    });
            join(2);
        });
        var snapshot = state();
        assertThat(snapshot.required("version").intValue()).isEqualTo(3);
        assertThat(snapshot.required("participants"))
                .extracting(member -> member.required("participant_id").asString())
                .containsExactlyInAnyOrder("state_p1", "state_p2", "state_p3");
    }

    @Test
    @DisplayName("동일하거나 이전 용어집 번호는 무시하고 미저장·불일치 용어집은 적용하지 않는다")
    void onlyAdvancesToPublishedVersion() {
        tx.executeWithoutResult(status -> create());
        addGlossary(2);
        service.updateGlossaryVersion(ROOM, 2);
        var published = state();
        assertThat(published.required("glossary_version").intValue()).isEqualTo(2);
        assertThat(published.required("version").intValue()).isEqualTo(2);
        service.updateGlossaryVersion(ROOM, 2);
        service.updateGlossaryVersion(ROOM, 1);
        assertThatThrownBy(() -> service.updateGlossaryVersion(ROOM, 3))
                .isInstanceOf(IllegalStateException.class);
        redis.opsForValue().set(GLOSSARY + 3, redis.opsForValue().get(GLOSSARY + 2));
        assertThatThrownBy(() -> service.updateGlossaryVersion(ROOM, 3))
                .isInstanceOf(IllegalStateException.class);
        assertThat(state()).isEqualTo(published);
    }

    @Test
    @DisplayName("커밋 전에는 이전 용어집을 읽고 취소된 버전은 다음 입장에도 적용하지 않는다")
    void exposesGlossaryOnlyAfterCommit() {
        tx.executeWithoutResult(status -> create());
        addGlossary(2);
        var original = state();
        tx.executeWithoutResult(status -> {
            service.updateGlossaryVersion(ROOM, 2);
            assertThat(state()).isEqualTo(original);
            status.setRollbackOnly();
        });
        assertThat(state()).isEqualTo(original);
        tx.executeWithoutResult(status -> join(2));
        var joined = state();
        assertThat(joined.required("participants").size()).isEqualTo(2);
        assertThat(joined.required("glossary_version").intValue()).isOne();
        tx.executeWithoutResult(status -> {
            service.updateGlossaryVersion(ROOM, 2);
            assertThat(state()).isEqualTo(joined);
        });
        assertThat(state().required("glossary_version").intValue()).isEqualTo(2);
        assertThat(state().required("participants")).isEqualTo(joined.required("participants"));
    }

    @Test
    @DisplayName("필수 필드가 없거나 번역이 문자열이 아닌 용어집은 거부하고 정상 용어집만 적용한다")
    void validatesTermsBeforeActivation() {
        tx.executeWithoutResult(status -> create());
        var original = state();
        String glossary =
                """
                {"glossary_version":2,"terms":[%s]}
                """;
        String term =
                """
                {"term_id":"t_1","layer":"ROOM","source_text":"개피","source_lang":"ko",
                 "translations":{"en":%s}}
                """;
        for (String invalid : List.of("{}", term.formatted("42"))) {
            redis.opsForValue().set(GLOSSARY + 2, glossary.formatted(invalid));
            assertThatThrownBy(() -> service.updateGlossaryVersion(ROOM, 2))
                    .isInstanceOf(IllegalStateException.class);
            assertThat(state()).isEqualTo(original);
        }
        redis.opsForValue().set(GLOSSARY + 2, glossary.formatted(term.formatted("\"one shot\"")));
        service.updateGlossaryVersion(ROOM, 2);
        assertThat(state().required("glossary_version").intValue()).isEqualTo(2);
    }

    @Test
    @DisplayName("입장과 용어집 갱신을 함께 취소하면 최초 상태로 복구한다")
    void rollsBackMultipleWrites() {
        tx.executeWithoutResult(status -> create());
        var before = state();
        addGlossary(2);
        tx.executeWithoutResult(status -> {
            join(2);
            service.updateGlossaryVersion(ROOM, 2);
            status.setRollbackOnly();
        });
        assertThat(state()).isEqualTo(before);
    }

    @Test
    @DisplayName("DB 롤백 후 Redis 복원 직전에 용어집을 변경해도 실패한 참여자를 남기지 않는다")
    void excludesRolledBackJoin() {
        tx.executeWithoutResult(status -> create());
        var before = state();
        addGlossary(2);
        tx.executeWithoutResult(status -> {
            join(2);
            status.setRollbackOnly();
        });
        injectRolledBackParticipant("state_p2");
        service.updateGlossaryVersion(ROOM, 2);
        assertThat(state().required("participants")).isEqualTo(before.required("participants"));
        assertThat(state().required("glossary_version").intValue()).isEqualTo(2);
    }

    @Test
    @DisplayName("같은 자리에 두 번 연속 입장이 취소되면 두 참여자 모두 제거하고 다음 입장을 허용한다")
    void excludesBothRolledBackJoins() {
        tx.executeWithoutResult(status -> create());
        var hostOnly = state().required("participants");
        tx.executeWithoutResult(status -> {
            join(2, "failed_a");
            status.setRollbackOnly();
        });
        assertThat(state().required("participants")).isEqualTo(hostOnly);
        injectRolledBackParticipant("failed_a");
        tx.executeWithoutResult(status -> {
            join(2, "failed_b");
            status.setRollbackOnly();
        });
        String ids = "SELECT participant_id FROM participants WHERE room_id = ? ORDER BY number";
        assertThat(db.queryForList(ids, String.class, ROOM)).containsExactly("state_p1");
        assertThat(state().required("participants")).isEqualTo(hostOnly);

        tx.executeWithoutResult(status -> join(2));
        assertThat(db.queryForList(ids, String.class, ROOM))
                .containsExactly("state_p1", "state_p2");
        var participants = state().required("participants");
        assertThat(participants.size()).isEqualTo(2);
        assertThat(participants.get(0)).isEqualTo(hostOnly.get(0));
        assertThat(participants.get(1).required("participant_id").asString()).isEqualTo("state_p2");
    }

    @Test
    @DisplayName("방 생성에 실패하면 용어집과 방 상태를 모두 지운다")
    void rollsBackCreation() {
        tx.executeWithoutResult(status -> {
            create();
            status.setRollbackOnly();
        });
        assertThat(redis.hasKey(STATE)).isFalse();
        assertThat(redis.hasKey(GLOSSARY + 1)).isFalse();
    }

    @Test
    @DisplayName("동시 입장과 두 용어집 변경이 겹쳐도 새 참여자와 최신 버전을 보존한다")
    void keepsLatestVersionAndParticipants() throws Exception {
        tx.executeWithoutResult(status -> create());
        addGlossary(2);
        addGlossary(3);
        var start = new CyclicBarrier(3);
        try (var pool = Executors.newFixedThreadPool(3)) {
            var joining =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        tx.executeWithoutResult(status -> join(2));
                        return null;
                    });
            var second =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        service.updateGlossaryVersion(ROOM, 2);
                        return null;
                    });
            var third =
                    pool.submit(() -> {
                        start.await(5, TimeUnit.SECONDS);
                        service.updateGlossaryVersion(ROOM, 3);
                        return null;
                    });
            for (var request : List.of(joining, second, third)) {
                request.get(10, TimeUnit.SECONDS);
            }
        }
        var snapshot = state();
        assertThat(snapshot.required("participants").size()).isEqualTo(2);
        assertThat(snapshot.required("participants").get(1).required("default_voice_id").asString())
                .isEqualTo("default_02");
        assertThat(snapshot.required("glossary_version").intValue()).isEqualTo(3);
        assertThat(snapshot.required("version").intValue()).isIn(3, 4);
    }
}
