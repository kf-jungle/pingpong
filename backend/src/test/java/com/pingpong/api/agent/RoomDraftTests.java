package com.pingpong.api.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.TextAi;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class RoomDraftTests {

    private static final String ROOM = "r_56";

    @Autowired JsonMapper json;
    @Autowired JdbcTemplate db;
    @Autowired RoomTokenService tokens;
    @Autowired StringRedisTemplate redis;
    @Autowired AiQuota quota;
    @MockitoBean TextAi ai;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
    }

    @AfterEach
    void clearUsage() {
        redis.delete(redis.keys("ai_usage:*"));
    }

    private static String contract(String name) throws Exception {
        return Files.readString(Path.of("../contracts/agent/" + name));
    }

    @Nested
    @DisplayName("방 초안")
    class DraftRoom {

        @BeforeEach
        void signUp() {
            consent(true);
        }

        @AfterEach
        void removeMember() {
            db.update("DELETE FROM users WHERE user_id = 'u_56'");
        }

        private void consent(@Nullable Boolean value) {
            db.update(
                    """
                    INSERT INTO users (user_id, nickname, tag, ai_processing_consent, ai_processing_version)
                    VALUES ('u_56', '플레이어', '0056', ?, 'account-v7')
                    ON CONFLICT (user_id) DO UPDATE SET ai_processing_consent = EXCLUDED.ai_processing_consent
                    """,
                    value);
        }

        private static MockHttpSession member() {
            var session = new MockHttpSession();
            var context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(
                    UsernamePasswordAuthenticationToken.authenticated(
                            "u_56", null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
            session.setAttribute(
                    HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
            return session;
        }

        private ResultActions draft(String body) throws Exception {
            return mvc.perform(
                    post("/api/v1/rooms/draft")
                            .session(member())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body));
        }

        private void answer(
                @Nullable String game,
                @Nullable String map,
                @Nullable Integer capacity,
                RoomDraftService.@Nullable Audience audience,
                String name) {
            when(ai.ask(eq(RoomDraftService.Draft.class), anyString(), anyMap()))
                    .thenReturn(
                            new RoomDraftService.Draft(
                                    Optional.ofNullable(game),
                                    Optional.ofNullable(map),
                                    Optional.ofNullable(capacity),
                                    Optional.ofNullable(audience),
                                    name));
        }

        @Test
        @DisplayName("문장에 없는 값은 비운 채로 계약 예시와 같은 형식으로 준다")
        void leavesUnsaidValuesEmpty() throws Exception {
            answer("lol", null, null, null, "칼바람 할 사람");

            var response =
                    draft(contract("draft.request.json"))
                            .andExpect(status().isOk())
                            .andReturn()
                            .getResponse();

            assertThat(json.readTree(response.getContentAsByteArray()))
                    .isEqualTo(json.readTree(contract("draft.response.json")));
            verify(ai)
                    .ask(
                            eq(RoomDraftService.Draft.class),
                            argThat(it -> it.contains("- pubg (배틀그라운드, 배그), maps: erangel (에란겔)")),
                            eq(Map.of("sentence", "칼바람 할 사람")));
        }

        @Test
        @DisplayName("문장에서 찾은 값을 그대로 준다")
        void returnsFoundValues() throws Exception {
            answer("pubg", "erangel", 4, RoomDraftService.Audience.ANYONE, "에란겔 스쿼드");

            draft("{\"text\":\"에란겔 스쿼드 아무나\"}")
                    .andExpect(jsonPath("$.game").value("pubg"))
                    .andExpect(jsonPath("$.map").value("erangel"))
                    .andExpect(jsonPath("$.capacity").value(4))
                    .andExpect(jsonPath("$.visibility").value("public"));

            answer("lol", null, 4, RoomDraftService.Audience.INVITED, "칼바람 4인큐");
            draft("{\"text\":\"칼바람 4인큐 친구만\"}")
                    .andExpect(jsonPath("$.visibility").value("private"));
        }

        @ParameterizedTest
        @CsvSource({"starcraft, erangel, 1", "lol, erangel, 11", ", erangel, 0"})
        @DisplayName("방 만들기가 받지 않는 게임, 맵, 인원은 찾지 못한 것으로 알린다")
        void dropsValuesThatCannotMakeRoom(String game, String map, int capacity) throws Exception {
            answer(game, map, capacity, null, "한 판");

            draft("{\"text\":\"한 판\"}")
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.game").value("lol".equals(game) ? "lol" : null))
                    .andExpect(jsonPath("$.map").value((Object) null))
                    .andExpect(jsonPath("$.capacity").value((Object) null));
        }

        @Test
        @DisplayName("방 이름이 길면 방 만들기가 받는 26자로 자르고 이모지를 반으로 자르지 않는다")
        void cutsLongName() throws Exception {
            answer("lol", null, null, null, "가".repeat(25) + "🎮🎮");

            draft("{\"text\":\"한 판\"}").andExpect(jsonPath("$.name").value("가".repeat(25)));
        }

        @Test
        @DisplayName("모델이 방 이름을 비우면 적은 문장을 이름으로 쓴다")
        void usesSentenceWhenNameIsBlank() throws Exception {
            answer(null, null, 5, RoomDraftService.Audience.ANYONE, " ");

            draft("{\"text\":\" 4/5  아무나 \"}")
                    .andExpect(jsonPath("$.name").value("4/5 아무나"))
                    .andExpect(jsonPath("$.capacity").value(5));
        }

        @Test
        @DisplayName("AI 가 실패하면 AI_FAILED 로 알린다")
        void reportsFailure() throws Exception {
            when(ai.ask(any(), anyString(), anyMap()))
                    .thenThrow(new ApiException(ErrorCode.AI_FAILED));

            draft("{\"text\":\"한 판\"}")
                    .andExpect(status().isBadGateway())
                    .andExpect(jsonPath("$.code").value("AI_FAILED"));
        }

        @ParameterizedTest
        @ValueSource(ints = {0, 1, 201})
        @DisplayName("빈 문장이나 200자를 넘는 문장은 AI 를 부르지 않고 거절한다")
        void rejectsInvalidText(int length) throws Exception {
            draft("{\"text\":\"%s\"}".formatted(length == 1 ? " " : "a".repeat(length)))
                    .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

            verifyNoInteractions(ai);
        }

        @ParameterizedTest
        @NullSource
        @ValueSource(booleans = false)
        @DisplayName("AI 처리 동의를 끄거나 아직 하지 않은 회원의 문장은 AI 로 보내지 않는다")
        void requiresAiConsent(@Nullable Boolean value) throws Exception {
            consent(value);

            draft("{\"text\":\"한 판\"}")
                    .andExpect(status().isUnprocessableContent())
                    .andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"));

            verifyNoInteractions(ai);
        }

        @Test
        @DisplayName("로그인하지 않으면 AI 를 부르지 않는다")
        void requiresLogin() throws Exception {
            mvc.perform(
                            post("/api/v1/rooms/draft")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{\"text\":\"한 판\"}"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("LOGIN_REQUIRED"));

            verifyNoInteractions(ai);
        }

        private ResultActions type(String text) throws Exception {
            var body = json.createObjectNode().put("event_id", "e_1").put("text", text);
            return mvc.perform(
                            post("/api/v1/agent/messages")
                                    .session(member())
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(body.toString()))
                    .andExpect(status().isOk());
        }

        @ParameterizedTest
        @ValueSource(strings = {"배그 듀오", "/방 배그 듀오", "/room  배그 듀오 "})
        @DisplayName("방 밖의 입력창은 문장이든 /방이든 초안을 만들어 확인을 기다린다")
        void draftsFromHomeInput(String text) throws Exception {
            answer("pubg", null, 2, null, "배그 듀오");

            var response = type(text).andReturn().getResponse().getContentAsByteArray();

            var shown = (ObjectNode) json.readTree(response);
            var example = (ObjectNode) json.readTree(contract("message.create_room.response.json"));
            assertThat(shown.without("command_id")).isEqualTo(example.without("command_id"));
            verify(ai).ask(any(), anyString(), eq(Map.of("sentence", "배그 듀오")));
        }

        @ParameterizedTest
        @CsvSource({
            "/음량 민재 40, INVALID_REQUEST, 방에 들어간 뒤에 쓸 수 있어요.",
            "/음량, INVALID_REQUEST, 방에 들어간 뒤에 쓸 수 있어요.",
            "/방, INVALID_REQUEST, 이렇게 적어 주세요: /방 배그 듀오",
            "/춤추기, COMMAND_NOT_FOUND, 그런 명령은 없어요.",
        })
        @DisplayName("방 밖에서 할 수 없는 슬래시 명령은 AI 를 부르지 않고 까닭을 알린다")
        void explainsRoomOnlyCommands(String text, String code, String reason) throws Exception {
            type(text)
                    .andExpect(jsonPath("$.state").value("rejected"))
                    .andExpect(jsonPath("$.code").value(code))
                    .andExpect(jsonPath("$.text").value(reason));

            verifyNoInteractions(ai);
        }

        @Test
        @DisplayName("방 밖의 입력창에서도 동의와 AI 실패를 코드로 알린다")
        void reportsHomeInputFailure() throws Exception {
            when(ai.ask(any(), anyString(), anyMap()))
                    .thenThrow(new ApiException(ErrorCode.AI_FAILED));
            type("한 판")
                    .andExpect(jsonPath("$.state").value("failed"))
                    .andExpect(jsonPath("$.code").value("AI_FAILED"));

            consent(false);
            type("한 판")
                    .andExpect(jsonPath("$.state").value("rejected"))
                    .andExpect(jsonPath("$.code").value("CONSENT_REQUIRED"))
                    .andExpect(jsonPath("$.text").value((Object) null));
        }
    }

    @Nested
    @DisplayName("초대 문구")
    class InviteMessage {

        private String token;

        @BeforeEach
        void openRoom() {
            db.update(
                    "INSERT INTO rooms (room_id, name, game, capacity, visibility) VALUES (?, '칼바람 아무나', 'lol', 5, 'private')",
                    ROOM);
            db.update(
                    """
                    INSERT INTO participants (participant_id, room_id, guest_id, number, nickname, is_host,
                        speak_lang, listen_lang, interpretation_on, voice_clone_on, transcript_consent,
                        ai_processing_consent, voice_sample_consent)
                    VALUES ('p_56', ?, 'g_56', 1, '플레이어', true, 'ko', 'ko', true, false, false, true, true)
                    """,
                    ROOM);
            token = tokens.issueTokens(ROOM, "p_56").roomToken();
        }

        @AfterEach
        void closeRoom() {
            tokens.revoke(ROOM, "p_56");
            db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
            db.update("DELETE FROM rooms WHERE room_id = ?", ROOM);
        }

        private ResultActions invite(String body) throws Exception {
            return mvc.perform(
                    post("/api/v1/rooms/" + ROOM + "/invite-message")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body));
        }

        private void answer(String message) {
            when(ai.ask(eq(RoomDraftService.Message.class), anyString(), anyMap()))
                    .thenReturn(new RoomDraftService.Message(message));
        }

        @Test
        @DisplayName("방 이름과 게임만 보내고 고른 언어의 문구를 계약 예시와 같은 형식으로 준다")
        void returnsMessage() throws Exception {
            answer("ARAM, anyone's welcome. Hop in!\n");

            var response =
                    invite(contract("invite-message.request.json"))
                            .andExpect(status().isOk())
                            .andReturn()
                            .getResponse();

            assertThat(json.readTree(response.getContentAsString(StandardCharsets.UTF_8)))
                    .isEqualTo(json.readTree(contract("invite-message.response.json")));
            verify(ai)
                    .ask(
                            eq(RoomDraftService.Message.class),
                            argThat(it -> it.contains("English") && it.contains("casual")),
                            eq(Map.of("room_name", "칼바람 아무나", "game", "리그 오브 레전드")));
        }

        @Test
        @DisplayName("담백한 말투를 고르면 지시가 달라진다")
        void changesTone() throws Exception {
            answer("칼바람 방에 초대해요.");

            invite("{\"lang\":\"ko\",\"tone\":\"plain\"}").andExpect(status().isOk());

            verify(ai)
                    .ask(
                            any(),
                            argThat(it -> it.contains("Korean") && it.contains("polite")),
                            anyMap());
        }

        @Test
        @DisplayName("회원의 방 초안과 초대 문구를 합쳐 세고, 하루 횟수를 다 쓰면 AI 를 부르지 않는다")
        void sharesDailyLimitWithDraft() throws Exception {
            db.update(
                    "INSERT INTO users (user_id, nickname, tag, ai_processing_consent, ai_processing_version) VALUES ('u_56', '플레이어', '0056', true, 'account-v7')");
            try {
                db.update(
                        "UPDATE participants SET user_id = 'u_56', guest_id = NULL WHERE participant_id = 'p_56'");
                answer("칼바람 방에 초대해요.");
                for (int i = 0; i < 99; i++) quota.use("u_56");

                invite("{\"lang\":\"ko\",\"tone\":\"plain\"}").andExpect(status().isOk());
                clearInvocations(ai);

                invite("{\"lang\":\"ko\",\"tone\":\"plain\"}")
                        .andExpect(status().isTooManyRequests())
                        .andExpect(jsonPath("$.code").value("AI_LIMIT_REACHED"));
                mvc.perform(
                                post("/api/v1/rooms/draft")
                                        .session(DraftRoom.member())
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content("{\"text\":\"한 판\"}"))
                        .andExpect(status().isTooManyRequests())
                        .andExpect(jsonPath("$.code").value("AI_LIMIT_REACHED"));
                verifyNoInteractions(ai);
            } finally {
                db.update("DELETE FROM participants WHERE room_id = ?", ROOM);
                db.update("DELETE FROM users WHERE user_id = 'u_56'");
            }
        }

        @ParameterizedTest
        @ValueSource(strings = {" ", "one\\ntwo", "long"})
        @DisplayName("비었거나 한 줄이 아니거나 너무 긴 문구는 쓰지 않는다")
        void rejectsUnusableMessage(String message) throws Exception {
            answer(message.equals("long") ? "a".repeat(121) : message.replace("\\n", "\n"));

            invite(contract("invite-message.request.json"))
                    .andExpect(status().isBadGateway())
                    .andExpect(jsonPath("$.code").value("AI_FAILED"));
        }

        @ParameterizedTest
        @ValueSource(
                strings = {
                    "{\"lang\":\"en\"}",
                    "{\"tone\":\"plain\"}",
                    "{\"lang\":\"en\",\"tone\":\"rude\"}"
                })
        @DisplayName("언어나 말투가 없거나 모르는 값이면 거절한다")
        void rejectsInvalidRequest(String body) throws Exception {
            invite(body).andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

            verifyNoInteractions(ai);
        }

        @Test
        @DisplayName("이미 나간 참여자는 방 이름을 읽지 못한다")
        void rejectsLeftParticipant() throws Exception {
            db.update("UPDATE participants SET left_at = now() WHERE participant_id = 'p_56'");

            invite(contract("invite-message.request.json"))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("ROOM_TOKEN_INVALID"));

            verifyNoInteractions(ai);
        }
    }
}
