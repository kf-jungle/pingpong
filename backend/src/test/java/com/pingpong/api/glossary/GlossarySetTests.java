package com.pingpong.api.glossary;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.pingpong.api.TestcontainersConfiguration;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.websocket.GlossaryAction;
import com.pingpong.api.websocket.GlossaryUpdatedData;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 민수(g_1)가 서버 gs_s의 소유자이고 Emma(g_2)와 지우(g_3)가 멤버다. 하루(g_4)는 서버 밖에 있다.
 *
 * <p>방 r_a는 민수와 Emma가, 방 r_b는 지우가, 방 r_c는 하루가, 방 r_d는 게스트가 연 배틀그라운드 방이다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class GlossarySetTests {
    private static final String SETS = "/api/v1/glossary-sets";
    private static final List<String> ROOMS = List.of("r_a", "r_b", "r_c", "r_d");

    @Autowired JdbcClient db;
    @Autowired JsonMapper json;
    @Autowired StringRedisTemplate redis;
    @Autowired RoomTokenService tokens;
    @Autowired RoomGlossarySnapshots snapshots;
    @MockitoSpyBean RoomEventPublisher events;
    private MockMvc mvc;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired FilterChainProxy security) {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(security).build();
        db.sql(
                        """
                        INSERT INTO users (user_id, nickname, tag)
                        VALUES ('g_1', '민수', '9401'), ('g_2', 'Emma', '9402'),
                               ('g_3', '지우', '9403'), ('g_4', '하루', '9404')
                        """)
                .update();
        db.sql(
                        "INSERT INTO servers (server_id, name, owner_user_id) VALUES ('gs_s', '우리 클랜', 'g_1')")
                .update();
        db.sql(
                        """
                        INSERT INTO server_members (server_id, user_id)
                        VALUES ('gs_s', 'g_1'), ('gs_s', 'g_2'), ('gs_s', 'g_3')
                        """)
                .update();
        ROOMS.forEach(this::openRoom);
        join("r_a", "g_1", true);
        join("r_a", "g_2", false);
        join("r_b", "g_3", true);
        join("r_c", "g_4", true);
        join("r_d", null, true);
    }

    @AfterEach
    void clearRedis() {
        for (var room : ROOMS) {
            snapshots.deleteAll(room);
            redis.delete("room:" + room + ":state");
        }
        for (var who : List.of("r_a/g_1", "r_a/g_2", "r_b/g_3", "r_c/g_4", "r_d/guest")) {
            tokens.revoke(who.split("/")[0], participant(who));
        }
    }

    private void openRoom(String room) {
        db.sql(
                        """
                        INSERT INTO rooms (room_id, name, game, map, capacity, visibility)
                        VALUES (?, '테스트 방', 'pubg', 'erangel', 4, 'private')
                        """)
                .param(room)
                .update();
        snapshots.createForNewRoom(room, "pubg", "erangel");
        redis.opsForValue()
                .set(
                        "room:" + room + ":state",
                        """
                        {"room_id":"%s","game":"pubg","map":"erangel","version":0,"glossary_version":1,"participants":[]}
                        """
                                .formatted(room));
    }

    private void join(String room, @Nullable String user, boolean host) {
        var who = room + "/" + (user == null ? "guest" : user);
        db.sql(
                        """
                        INSERT INTO participants (participant_id, room_id, user_id, guest_id, number,
                            nickname, is_host, speak_lang, listen_lang, interpretation_on,
                            voice_clone_on, transcript_consent, ai_processing_consent, voice_sample_consent)
                        VALUES (:id, :room, :user, :guest, :number, '플레이어', :host, 'ko', 'ko', true,
                            false, false, true, true)
                        """)
                .param("id", participant(who))
                .param("room", room)
                .param("user", user)
                .param("guest", user == null ? "guest_1" : null)
                .param("number", host ? 1 : 2)
                .param("host", host)
                .update();
    }

    private static String participant(String who) {
        return "p_" + who.replace("/", "_");
    }

    private static MockHttpSession login(String id) {
        var session = new MockHttpSession();
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        id, null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));
        session.setAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        return session;
    }

    private ResultActions send(String user, MockHttpServletRequestBuilder request)
            throws Exception {
        return mvc.perform(request.session(login(user)));
    }

    /** {@code who} 는 "방/사람"이다. 그 사람의 방 토큰으로 방 API를 부른다. */
    private ResultActions inRoom(String who, MockHttpServletRequestBuilder request)
            throws Exception {
        var token = tokens.issueTokens(who.split("/")[0], participant(who)).roomToken();
        return mvc.perform(request.header("Authorization", "Bearer " + token));
    }

    private static String path(String who, String rest) {
        return "/api/v1/rooms/" + who.split("/")[0] + rest;
    }

    private ResultActions register(String who, String word, String translation, String more)
            throws Exception {
        return inRoom(
                who,
                post(path(who, "/glossary"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                "{\"source_text\":\"%s\",\"source_lang\":\"ko\",\"translations\":{\"en\":\"%s\"}%s}"
                                        .formatted(word, translation, more)));
    }

    private ResultActions save(String user, String room, String name, @Nullable String server)
            throws Exception {
        var body = json.createObjectNode().put("name", name).put("room_id", room);
        if (server != null) body.put("server_id", server);
        return send(
                user, post(SETS).contentType(MediaType.APPLICATION_JSON).content(body.toString()));
    }

    private String saved(ResultActions response) throws Exception {
        return read(response.andExpect(status().isCreated())).get("glossary_set_id").asString();
    }

    private ResultActions load(String who, String set) throws Exception {
        return inRoom(
                who,
                post(path(who, "/glossary-sets"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"glossary_set_id\":\"" + set + "\"}"));
    }

    private ResultActions change(String who, String body) throws Exception {
        return inRoom(
                who, patch(path(who, "")).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private JsonNode read(ResultActions response) throws Exception {
        return json.readTree(response.andReturn().getResponse().getContentAsString());
    }

    private List<String> listed(String who) throws Exception {
        var words = new ArrayList<String>();
        for (var term : read(inRoom(who, get(path(who, "/glossary")))).get("items")) {
            words.add(term.get("source_text").asString());
        }
        return words;
    }

    private JsonNode state(String room) {
        return json.readTree(redis.opsForValue().get("room:" + room + ":state"));
    }

    /** 워커가 다음 발화에서 쓸 영어 번역. 용어집에 없으면 null 이다. */
    private @Nullable String workerUses(String room, String word) {
        var version = state(room).get("glossary_version").asInt();
        var glossary =
                json.readTree(redis.opsForValue().get("room:" + room + ":glossary:v" + version));
        for (var term : glossary.get("terms")) {
            if (term.get("source_text").asString().equals(word)) {
                return term.get("translations").get("en").asString();
            }
        }
        return null;
    }

    private void giveGlossaryRole(String user) {
        db.sql(
                        """
                        INSERT INTO server_custom_roles
                            (server_id, role_id, name, color, position, manage_glossary)
                        VALUES ('gs_s', 'gr_1', '용어 담당', '#168268', 1, true)
                        """)
                .update();
        db.sql("INSERT INTO server_custom_role_assignments VALUES ('gs_s', ?, 'gr_1')")
                .param(user)
                .update();
    }

    @Test
    @DisplayName("다른 방에서 불러온 용어집은 게임을 바꾸면 숨고, 돌아오면 다시 쓴다. 모든 게임용 용어는 남는다")
    void hidesLoadedTermsOfAnotherGame() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "").andExpect(status().isCreated());
        register("r_a/g_1", "영민", "Youngmin", ",\"all_games\":true")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.all_games").value(true));
        var set = saved(save("g_1", "r_a", " 우리 팀 콜 ", "gs_s"));

        load("r_b/g_3", set)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(2))
                .andExpect(jsonPath("$.kept").value(0))
                .andExpect(jsonPath("$.hidden").value(0));
        verify(events).publishGlossaryUpdated("r_b", GlossaryAction.RELOAD, null);
        assertThat(workerUses("r_b", "뒷집")).isEqualTo("back house");
        assertThat(workerUses("r_b", "자기장")).as("배틀그라운드 기본 용어").isNotNull();

        change("r_b/g_3", "{\"game\":\"valorant\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.game").value("valorant"))
                .andExpect(jsonPath("$.map").value(nullValue()));
        assertThat(state("r_b").get("game").asString()).isEqualTo("valorant");
        assertThat(state("r_b").get("map").isNull()).isTrue();
        assertThat(listed("r_b/g_3")).containsExactly("영민");
        assertThat(workerUses("r_b", "뒷집")).isNull();
        assertThat(workerUses("r_b", "자기장")).isNull();
        assertThat(workerUses("r_b", "영민")).isEqualTo("Youngmin");

        change("r_b/g_3", "{\"game\":\"pubg\",\"map\":\"erangel\"}").andExpect(status().isOk());
        assertThat(listed("r_b/g_3")).containsExactlyInAnyOrder("뒷집", "영민");
        assertThat(workerUses("r_b", "뒷집")).isEqualTo("back house");
    }

    @Test
    @DisplayName("저장, 목록, 불러오기, 알림의 필드가 contracts 예시와 같다")
    void matchesExamples() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "");
        var request = example("glossary/set.create.request.json");
        var body =
                request.toString()
                        .replace(request.get("room_id").asString(), "r_a")
                        .replace(request.get("server_id").asString(), "gs_s");
        var set =
                read(
                        send(
                                        "g_1",
                                        post(SETS)
                                                .contentType(MediaType.APPLICATION_JSON)
                                                .content(body))
                                .andExpect(status().isCreated()));
        var list = example("glossary/sets.response.json");
        var item = list.required("items").get(0);
        assertThat(set.propertyNames()).isEqualTo(item.propertyNames());
        assertThat(set.get("server").propertyNames()).isEqualTo(item.get("server").propertyNames());
        var listed = read(send("g_1", get(SETS)));
        assertThat(listed.propertyNames()).isEqualTo(list.propertyNames());
        assertThat(listed.get("items").get(0)).isEqualTo(set);
        assertThat(listed.get("save_to").get(0).propertyNames())
                .isEqualTo(list.get("save_to").get(0).propertyNames());

        var terms = example("glossary/set.terms.response.json");
        var words = read(send("g_1", get(SETS + "/" + set.get("glossary_set_id").asString())));
        assertThat(words.propertyNames()).isEqualTo(terms.propertyNames());
        assertThat(words.get("items").get(0)).isEqualTo(terms.get("items").get(1));

        assertThat(example("glossary/set.load.request.json").propertyNames())
                .containsExactly("glossary_set_id");
        var loaded = read(load("r_b/g_3", set.get("glossary_set_id").asString()));
        assertThat(loaded.propertyNames())
                .isEqualTo(example("glossary/set.load.response.json").propertyNames());
        assertThat(json.<JsonNode>valueToTree(new GlossaryUpdatedData(GlossaryAction.RELOAD, null)))
                .isEqualTo(example("websocket/glossary.updated.reload.json").get("data"));
    }

    private JsonNode example(String file) throws Exception {
        return json.readTree(Files.readString(Path.of("../contracts", file)));
    }

    @Test
    @DisplayName("방에 이미 있는 말은 그대로 두고, 다른 게임의 용어는 숨긴 채 넣는다")
    void keepsRoomTermsWhenLoading() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "");
        register("r_a/g_1", "영민", "Youngmin", ",\"all_games\":true");
        register("r_a/g_1", "차고 집", "garage", "");
        var set = saved(save("g_1", "r_a", "우리 팀 콜", "gs_s"));

        // 띄어쓰기가 달라도 같은 말이다.
        register("r_b/g_3", "차고집", "garage house", ",\"all_games\":true");
        change("r_b/g_3", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        load("r_b/g_3", set)
                .andExpect(jsonPath("$.added").value(2))
                .andExpect(jsonPath("$.kept").value(1))
                .andExpect(jsonPath("$.hidden").value(1));
        assertThat(listed("r_b/g_3")).containsExactlyInAnyOrder("차고집", "영민");

        change("r_b/g_3", "{\"game\":\"pubg\"}").andExpect(status().isOk());
        assertThat(workerUses("r_b", "뒷집")).isEqualTo("back house");
        assertThat(workerUses("r_b", "차고집")).isEqualTo("garage house");

        // 모두 방에 있으면 용어집 번호를 올리거나 알리지 않는다.
        var version = state("r_b").get("glossary_version").asInt();
        load("r_b/g_3", set).andExpect(jsonPath("$.added").value(0));
        assertThat(state("r_b").get("glossary_version").asInt()).isEqualTo(version);
        verify(events).publishGlossaryUpdated("r_b", GlossaryAction.RELOAD, null);
    }

    @Test
    @DisplayName("불러온 뒤 원본을 지워도 방의 용어는 남는다")
    void copiesInsteadOfLinking() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "");
        var set = saved(save("g_1", "r_a", "우리 팀 콜", "gs_s"));
        load("r_b/g_3", set).andExpect(status().isOk());
        send("g_1", delete(SETS + "/" + set)).andExpect(status().isNoContent());
        assertThat(workerUses("r_b", "뒷집")).isEqualTo("back house");
        send("g_1", delete(SETS + "/" + set)).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("내 용어집은 나만, 서버 용어집은 지금 멤버만 보고 불러온다")
    void limitsReadingToOwnerAndMembers() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "");
        var mine = saved(save("g_1", "r_a", "내 용어", null));
        var shared = saved(save("g_1", "r_a", "우리 팀 콜", "gs_s"));

        send("g_1", get(SETS))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.save_to[*].server_id", contains("gs_s")));
        send("g_3", get(SETS))
                .andExpect(jsonPath("$.items[*].glossary_set_id", contains(shared)))
                .andExpect(jsonPath("$.items[0].server.name").value("우리 클랜"))
                .andExpect(jsonPath("$.items[0].game").value("pubg"))
                .andExpect(jsonPath("$.items[0].term_count").value(1))
                .andExpect(jsonPath("$.items[0].can_delete").value(false))
                .andExpect(jsonPath("$.save_to", empty()));
        send("g_4", get(SETS)).andExpect(jsonPath("$.items", empty()));

        // 용어집 관리 권한이 없는 멤버도 안의 용어는 본다.
        send("g_3", get(SETS + "/" + shared))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].source_text", contains("뒷집")));
        send("g_3", get(SETS + "/" + mine)).andExpect(status().isNotFound());
        send("g_4", get(SETS + "/" + shared)).andExpect(status().isNotFound());
        mvc.perform(get(SETS + "/" + shared)).andExpect(status().isUnauthorized());

        load("r_b/g_3", mine).andExpect(status().isNotFound());
        load("r_c/g_4", shared).andExpect(status().isNotFound());
        load("r_d/guest", shared).andExpect(status().isNotFound());
        load("r_a/g_2", shared).andExpect(status().isForbidden());
        assertThat(listed("r_c/g_4")).isEmpty();

        db.sql("DELETE FROM server_members WHERE user_id = 'g_3'").update();
        send("g_3", get(SETS)).andExpect(jsonPath("$.items", empty()));
        send("g_3", get(SETS + "/" + shared)).andExpect(status().isNotFound());
        load("r_b/g_3", shared).andExpect(status().isNotFound());
        verify(events, never()).publishGlossaryUpdated("r_b", GlossaryAction.RELOAD, null);
    }

    @Test
    @DisplayName("서버 용어집은 용어집 관리를 켠 역할을 맡아야 저장하고 지운다")
    void requiresPermissionToSaveForServer() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "");
        save("g_2", "r_a", "우리 팀 콜", "gs_s").andExpect(status().isForbidden());
        var owners = saved(save("g_1", "r_a", "우리 팀 콜", "gs_s"));
        send("g_2", delete(SETS + "/" + owners)).andExpect(status().isForbidden());

        giveGlossaryRole("g_2");
        send("g_2", get(SETS))
                .andExpect(jsonPath("$.items[0].can_delete").value(true))
                .andExpect(jsonPath("$.save_to[*].server_id", contains("gs_s")));
        saved(save("g_2", "r_a", "우리 팀 콜", "gs_s"));
        send("g_2", delete(SETS + "/" + owners)).andExpect(status().isNoContent());
        send("g_4", delete(SETS + "/" + owners)).andExpect(status().isNotFound());
        save("g_4", "r_c", "우리 팀 콜", "gs_s").andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("저장할 용어가 없거나, 이름이 잘못됐거나, 참여 중인 방이 아니면 저장하지 않는다")
    void rejectsInvalidSave() throws Exception {
        save("g_1", "r_a", "우리 팀 콜", null).andExpect(status().isUnprocessableContent());
        register("r_a/g_1", "뒷집", "back house", "");
        save("g_1", "r_a", "  ", null).andExpect(status().isUnprocessableContent());
        save("g_1", "r_a", "가".repeat(41), null).andExpect(status().isUnprocessableContent());
        save("g_3", "r_a", "우리 팀 콜", null).andExpect(status().isForbidden());
        mvc.perform(get(SETS)).andExpect(status().isUnauthorized());
        assertThat(db.sql("SELECT count(*) FROM glossary_sets").query(Integer.class).single())
                .isZero();
    }

    @Test
    @DisplayName("다른 게임을 하는 동안 숨긴 용어는 저장하지 않는다")
    void savesOnlyVisibleTerms() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "");
        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        register("r_a/g_1", "헤븐", "heaven", "").andExpect(status().isCreated());
        save("g_1", "r_a", "발로란트 콜", null)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.game").value("valorant"))
                .andExpect(jsonPath("$.term_count").value(1))
                .andExpect(jsonPath("$.server").value(nullValue()));
    }

    @Test
    @DisplayName("화면을 보는 사이 게임이 바뀌었으면 용어도 용어집도 저장하지 않는다")
    void rejectsSaveForPreviousGame() throws Exception {
        register("r_a/g_1", "영민", "Youngmin", ",\"all_games\":true,\"game\":\"pubg\"")
                .andExpect(status().isCreated());
        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());

        register("r_a/g_2", "뒷집", "back house", ",\"old_translations\":{},\"game\":\"pubg\"")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ROOM_GAME_CHANGED"));
        assertThat(listed("r_a/g_1")).containsExactly("영민");
        send(
                        "g_1",
                        post(SETS)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"name\":\"배그 콜\",\"room_id\":\"r_a\",\"game\":\"pubg\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ROOM_GAME_CHANGED"));
        send("g_1", get(SETS)).andExpect(jsonPath("$.items", empty()));

        register("r_a/g_2", "헤븐", "heaven", ",\"game\":\"valorant\"")
                .andExpect(status().isCreated());
    }

    @Test
    @DisplayName("지우려는 사이 게임이 바뀌어 숨은 용어는 지우지 않는다")
    void keepsHiddenTerm() throws Exception {
        var term = read(register("r_a/g_1", "뒷집", "back house", "")).get("term_id").asString();
        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        inRoom("r_a/g_1", delete(path("r_a/g_1", "/glossary/" + term)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ROOM_GAME_CHANGED"));

        change("r_a/g_1", "{\"game\":\"pubg\"}").andExpect(status().isOk());
        assertThat(listed("r_a/g_1")).containsExactly("뒷집");

        // 모든 게임용이어도 지금 게임의 같은 말에 가려져 있으면 지우지 않는다.
        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        var everywhere =
                read(register("r_a/g_1", "뒷집", "rear house", ",\"all_games\":true"))
                        .get("term_id")
                        .asString();
        change("r_a/g_1", "{\"game\":\"pubg\"}").andExpect(status().isOk());
        inRoom("r_a/g_1", delete(path("r_a/g_1", "/glossary/" + everywhere)))
                .andExpect(status().isConflict());

        inRoom("r_a/g_1", delete(path("r_a/g_1", "/glossary/" + term)))
                .andExpect(status().isNoContent());
        assertThat(workerUses("r_a", "뒷집")).isEqualTo("rear house");
    }

    @Test
    @DisplayName("방의 같은 말이 다른 게임용이라 숨어 있으면, 불러온 모든 게임용 용어를 쓴다")
    void loadsAllGamesTermOverHiddenOne() throws Exception {
        register("r_a/g_1", "영민", "Youngmin", ",\"all_games\":true");
        var set = saved(save("g_1", "r_a", "우리 팀 콜", "gs_s"));
        register("r_b/g_3", "영민", "Young Min", "");

        load("r_b/g_3", set).andExpect(jsonPath("$.kept").value(1));
        change("r_b/g_3", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        load("r_b/g_3", set)
                .andExpect(jsonPath("$.added").value(1))
                .andExpect(jsonPath("$.hidden").value(0));
        assertThat(workerUses("r_b", "영민")).isEqualTo("Youngmin");

        change("r_b/g_3", "{\"game\":\"pubg\"}").andExpect(status().isOk());
        assertThat(workerUses("r_b", "영민")).as("방에서 고친 번역").isEqualTo("Young Min");
    }

    @Test
    @DisplayName("같은 말을 게임마다 다르게 등록할 수 있고, 모든 게임용보다 그 게임의 번역을 먼저 쓴다")
    void prefersTermOfCurrentGame() throws Exception {
        register("r_a/g_1", "집", "house", "").andExpect(status().isCreated());
        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        register("r_a/g_1", "집", "home", ",\"all_games\":true").andExpect(status().isCreated());
        assertThat(workerUses("r_a", "집")).isEqualTo("home");

        change("r_a/g_1", "{\"game\":\"pubg\"}").andExpect(status().isOk());
        assertThat(listed("r_a/g_1")).containsExactly("집");
        assertThat(workerUses("r_a", "집")).isEqualTo("house");

        // 쓰는 곳을 보내지 않으면 번역만 바꾸고, 모든 게임으로 바꾸면 가려져 있던 용어를 대신한다.
        register("r_a/g_1", "집", "hut", "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.all_games").value(false));
        register("r_a/g_1", "집", "hut", ",\"all_games\":true")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.all_games").value(true));
        assertThat(
                        db.sql("SELECT count(*) FROM room_terms WHERE room_id = 'r_a'")
                                .query(Integer.class)
                                .single())
                .isOne();
        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        assertThat(workerUses("r_a", "집")).isEqualTo("hut");
    }

    @Test
    @DisplayName("한 게임의 용어를 모든 게임용으로 바꿔도, 대신하는 용어에만 있던 번역과 뜻은 남는다")
    void keepsTranslationsOfReplacedTerm() throws Exception {
        register("r_a/g_1", "집", "house", "").andExpect(status().isCreated());
        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        inRoom(
                        "r_a/g_1",
                        post(path("r_a/g_1", "/glossary"))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"source_text":"집","source_lang":"ko","meaning":"숨는 곳",
                                         "translations":{"en":"home","ja":"家"},"all_games":true}
                                        """))
                .andExpect(status().isCreated());
        change("r_a/g_1", "{\"game\":\"pubg\"}").andExpect(status().isOk());

        register("r_a/g_1", "집", "hut", ",\"all_games\":true")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.meaning").value("숨는 곳"))
                .andExpect(jsonPath("$.translations.en").value("hut"))
                .andExpect(jsonPath("$.translations.ja").value("家"));
        assertThat(listed("r_a/g_1")).containsExactly("집");
    }

    @Test
    @DisplayName("게임을 고르지 않은 음성방에서 적은 용어는 게임을 골라도 남는다")
    void keepsTermsOfVoiceRoomWithoutGame() throws Exception {
        db.sql("UPDATE rooms SET game = 'voice', map = NULL WHERE room_id = 'r_a'").update();
        register("r_a/g_1", "집", "house", ",\"all_games\":false")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.all_games").value(true));

        change("r_a/g_1", "{\"game\":\"valorant\"}").andExpect(status().isOk());
        assertThat(listed("r_a/g_1")).containsExactly("집");
        assertThat(workerUses("r_a", "집")).isEqualTo("house");
    }

    @Test
    @DisplayName("맵만 바꾸면 게임은 그대로고, 맵을 비우면 모든 맵의 용어를 쓴다")
    void changesOnlyMap() throws Exception {
        register("r_a/g_1", "뒷집", "back house", "");
        change("r_a/g_1", "{\"map\":null}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.game").value("pubg"))
                .andExpect(jsonPath("$.map").value(nullValue()));
        assertThat(state("r_a").get("map").isNull()).isTrue();
        assertThat(listed("r_a/g_1")).containsExactly("뒷집");
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(
            strings = {
                "{\"game\":\"chess\"}",
                "{\"game\":null}",
                "{\"game\":1}",
                "{\"map\":\"ascent\"}",
                "{\"game\":\"valorant\",\"map\":\"erangel\"}"
            })
    @DisplayName("지원하지 않는 게임이나 맵이면 방을 바꾸지 않는다")
    void rejectsUnknownGame(String body) throws Exception {
        change("r_a/g_1", body).andExpect(status().isUnprocessableContent());
        assertThat(state("r_a").get("version").asInt()).isZero();
    }

    @Test
    @DisplayName("별명의 주인도 함께 저장하고, 불러온 방에 그 회원이 있으면 지금 닉네임으로 통역한다")
    void keepsAliasOwner() throws Exception {
        inRoom(
                        "r_a/g_1",
                        post(path("r_a/g_1", "/glossary"))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"source_text\":\"찬영\",\"source_lang\":\"ko\",\"translations\":{},\"alias_participant_id\":\"p_r_a_g_2\"}"))
                .andExpect(status().isCreated());
        var set = saved(save("g_1", "r_a", "우리 별명", "gs_s"));
        var words = read(send("g_1", get(SETS + "/" + set)));
        assertThat(words.at("/items/0/alias_of").asString()).isEqualTo("플레이어");
        assertThat(words.toString()).doesNotContain("g_2");

        join("r_b", "g_2", false);
        db.sql("UPDATE participants SET nickname = '새 이름' WHERE participant_id = 'p_r_b_g_2'")
                .update();
        load("r_b/g_3", set).andExpect(status().isOk());

        var terms = read(inRoom("r_b/g_3", get(path("r_b/g_3", "/glossary"))));
        assertThat(terms.at("/items/0/alias_of").asString()).isEqualTo("새 이름");
        assertThat(terms.at("/items/0/translations/en").asString()).isEqualTo("새 이름");
        assertThat(redis.opsForValue().get("room:r_b:glossary:v2")).contains("새 이름");
    }
}
