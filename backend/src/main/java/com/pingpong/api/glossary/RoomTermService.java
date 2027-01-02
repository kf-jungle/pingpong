package com.pingpong.api.glossary;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.game.Games;
import com.pingpong.api.room.RoomParticipation;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** 방 용어를 등록하거나 고치거나 지우고, 그 방의 다음 발화부터 반영한다. */
@Service
public class RoomTermService {

    record Registered(TermResponse term, boolean isNew) {}

    /**
     * 어떤 말에 지금 쓰는 번역과 뜻
     *
     * @param translations 기본 용어까지 합친 번역
     * @param meaning 방에서 쓴 뜻. 별명이면 그 사람의 닉네임이다.
     * @param stored 방에 저장한 그대로의 용어. 없으면 null 이다.
     */
    record Current(
            String game,
            Map<Lang, String> translations,
            @Nullable String meaning,
            @Nullable RoomTerm stored) {}

    /**
     * 같은 용어인지 가르는 기준. 워커({@code terms_between})처럼 띄어쓰기와 대소문자를 무시한다.
     *
     * <p>기준이 다르면 {@code Push}와 {@code push}가 따로 저장되고, 두 번역이 모두 AI에 전달된다.
     */
    private record Key(String sourceLang, String word) {
        static Key of(String sourceLang, String sourceText) {
            var word = sourceText.replaceAll("(?U)\\s+", "");
            return new Key(sourceLang, word.toUpperCase(Locale.ROOT).toLowerCase(Locale.ROOT));
        }

        static Key of(TermEntry term) {
            return of(term.sourceLang(), term.sourceText());
        }
    }

    private final RoomTerms roomTerms;
    private final DefaultTerms defaultTerms;
    private final RoomGlossarySnapshots snapshots;
    private final RoomParticipation participation;
    private final RoomTokenService tokens;
    private final TermTranslator translator;
    private final AiQuota quota;

    RoomTermService(
            RoomTerms roomTerms,
            DefaultTerms defaultTerms,
            RoomGlossarySnapshots snapshots,
            RoomParticipation participation,
            RoomTokenService tokens,
            TermTranslator translator,
            AiQuota quota) {
        this.roomTerms = roomTerms;
        this.defaultTerms = defaultTerms;
        this.snapshots = snapshots;
        this.participation = participation;
        this.tokens = tokens;
        this.translator = translator;
        this.quota = quota;
    }

    List<TermResponse> list(RoomParticipant me) {
        requireActive(me);
        return visible(me.roomId(), findRoom(me.roomId()).game()).stream()
                .map(RoomTermService::toResponse)
                .toList();
    }

    /** 저장할 용어집에 담을 용어. 지금 방의 용어집 화면에 나오는 것과 같다. */
    List<TermEntry> visibleEntries(String roomId, @Nullable String seenGame) {
        var game = findRoom(roomId).game();
        requireSameGame(seenGame, game);
        return visible(roomId, game).stream().map(RoomTerm::entry).toList();
    }

    private RoomTerms.Room findRoom(String roomId) {
        return roomTerms.findRoom(roomId).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private List<RoomTerm> visible(String roomId, String game) {
        return visible(roomId, roomTerms.findAll(roomId), game);
    }

    /** 지금 게임에서 쓰는 방 용어. 별명은 그 사람이 지금 쓰는 닉네임으로 통역한다. */
    private List<RoomTerm> visible(String roomId, List<RoomTerm> terms, String game) {
        var ofGame = ofGame(terms, game);
        if (ofGame.stream().allMatch(term -> term.aliasOf() == null)) return ofGame;
        var people = participation.findIdentities(roomId);
        return ofGame.stream()
                .map(term ->
                        owners(term, people).findFirst().map(it -> rename(term, it)).orElse(term))
                .toList();
    }

    /** 회원은 회원 ID 로, 게스트는 닉네임으로 찾는다. 이 방에 없으면 비어 있고, 게스트는 닉네임이 같은 사람이 여럿일 수 있다. */
    private static Stream<RoomParticipation.Identity> owners(
            RoomTerm term, List<RoomParticipation.Identity> people) {
        var owner = term.aliasOf();
        if (owner == null) return Stream.empty();
        return people.stream()
                .filter(it ->
                        owner.userId() != null
                                ? owner.userId().equals(it.userId())
                                : owner.nickname().equals(it.nickname()));
    }

    private static RoomTerm rename(RoomTerm alias, RoomParticipation.Identity owner) {
        var entry = alias.entry();
        return new RoomTerm(
                alias.termId(),
                new TermEntry(
                        entry.game(),
                        entry.sourceText(),
                        entry.sourceLang(),
                        entry.meaning(),
                        nicknames(entry.sourceLang(), owner.nickname()),
                        new TermEntry.AliasOwner(owner.nickname(), alias.aliasOf().userId())),
                alias.createdBy());
    }

    /** 별명은 어느 언어로 통역해도 화면에 보이는 닉네임으로 부른다. */
    private static Map<String, String> nicknames(String sourceLang, String nickname) {
        return Stream.of(Lang.values())
                .map(RoomTermService::code)
                .filter(it -> !it.equals(sourceLang))
                .collect(Collectors.toMap(it -> it, it -> nickname));
    }

    /** 참여자마다 부르는 별명. 음성 명령에서 누구인지 찾는 데 쓴다. */
    public Map<String, List<String>> findAliases(String roomId) {
        var people = participation.findIdentities(roomId);
        var aliases = new HashMap<String, List<String>>();
        for (var term : ofGame(roomTerms.findAll(roomId), findRoom(roomId).game())) {
            owners(term, people)
                    .forEach(it ->
                            aliases.computeIfAbsent(it.participantId(), id -> new ArrayList<>())
                                    .add(term.sourceText()));
        }
        return aliases;
    }

    Current findCurrent(String roomId, String sourceText, Lang sourceLang) {
        var key = Key.of(code(sourceLang), sourceText);
        var room = findRoom(roomId);
        // 화면에 보일 뜻과 저장할 때 비교할 용어가 어긋나지 않게 한 번만 읽는다.
        var all = roomTerms.findAll(roomId);
        var registered = visible(roomId, all, room.game());
        var applied = merge(defaultTerms.find(room.game(), room.map()), registered).get(key);
        var meaning =
                find(registered, key)
                        .map(it -> it.aliasOf() == null ? it.meaning() : it.aliasOf().nickname())
                        .orElse(null);
        return new Current(
                room.game(),
                applied == null ? Map.of() : toLangs(applied.translations()),
                meaning,
                findStored(all, room.game(), key).orElse(null));
    }

    /** 별명을 주인의 지금 닉네임으로 바꾸지 않는다. 주인이 들어오거나 나가도 용어가 바뀐 것은 아니다. */
    private static Optional<RoomTerm> findStored(List<RoomTerm> all, String game, Key key) {
        return find(ofGame(all, game), key);
    }

    private static Optional<RoomTerm> find(List<RoomTerm> terms, Key key) {
        return terms.stream().filter(term -> Key.of(term.entry()).equals(key)).findFirst();
    }

    /** 화면을 보는 사이 방장이 게임을 바꿨으면 거절한다. 그대로 저장하면 다른 게임의 용어가 된다. */
    private static void requireSameGame(@Nullable String seen, String now) {
        if (seen != null && !seen.equals(now)) {
            throw new ApiException(ErrorCode.ROOM_GAME_CHANGED);
        }
    }

    /**
     * 뜻에 맞는 번역을 만들어 지금 쓰는 번역과 함께 돌려준다. 아무것도 저장하지 않는다.
     *
     * <p>모델을 부르는 동안 방을 잠그지 않는다. 그사이 용어가 바뀌면 저장할 때 {@code TERM_CONFLICT} 로 알게 된다.
     */
    PreviewTermResponse preview(RoomParticipant me, PreviewTermRequest request) {
        var sourceText = request.sourceText().strip();
        var meaning = request.meaning().strip();
        if (sourceText.isEmpty()
                || meaning.isEmpty()
                || request.targetLang() == request.sourceLang()) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var current = findCurrent(me.roomId(), sourceText, request.sourceLang());
        var personId =
                participation
                        .findPersonId(me.roomId(), me.participantId())
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));

        quota.use(personId);
        // 통역 확인과 용어집 화면은 고칠 언어를 보낸다. 없으면 한국어와 영어 사이로 만든다.
        var to =
                request.targetLang() != null
                        ? request.targetLang()
                        : request.sourceLang() == Lang.KO ? Lang.EN : Lang.KO;
        var expression =
                translator.translate(sourceText, request.sourceLang(), meaning, to, current.game());
        return new PreviewTermResponse(
                Map.of(to, expression), current.translations(), current.meaning());
    }

    /**
     * 워커가 읽는 용어집까지 바꾼 뒤에야 저장을 확정한다. 바꾸지 못하면 DB 저장도 취소하므로, 성공 응답을 받은 용어는 다음 발화부터 쓰인다.
     *
     * <p>기존 용어를 고칠 수 있는 범위({@code glossary_edit})는 아직 바꾸는 기능이 없어 모든 방이 기본값인 전체 허용이다. 그래서 참여자인지만
     * 확인한다.
     */
    @Transactional
    Registered register(RoomParticipant me, RegisterTermRequest request, String token) {
        return save(me, request, lockRoom(me, token));
    }

    /**
     * 워커가 마이크로 누구인지 확인한 사람이 말로 등록한다. 브라우저의 입장 토큰은 없다.
     *
     * @param seen 저장해도 되는지 물을 때 방에 있던 용어. 그사이 바뀌었으면 거절한다.
     */
    @Transactional
    Registered registerSpoken(
            RoomParticipant me, RegisterTermRequest request, @Nullable RoomTerm seen) {
        var room = lockRoom(me);
        requireSameGame(request.game(), room.game());
        var key = Key.of(code(request.sourceLang()), request.sourceText());
        if (!findStored(roomTerms.findAll(me.roomId()), room.game(), key)
                .equals(Optional.ofNullable(seen))) {
            throw new ApiException(ErrorCode.TERM_CONFLICT);
        }
        return save(me, request, room);
    }

    private Registered save(RoomParticipant me, RegisterTermRequest request, RoomTerms.Room room) {
        var sourceLang = code(request.sourceLang());
        var sourceText = request.sourceText().strip();
        var key = Key.of(sourceLang, sourceText);
        var aliasOf = findAliasOwner(me.roomId(), request);
        var translations =
                aliasOf == null
                        ? toCodes(request.translations())
                        : nicknames(sourceLang, aliasOf.nickname());
        if (sourceText.isEmpty()
                || translations.isEmpty()
                || translations.containsKey(sourceLang)
                || translations.containsValue("")) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }

        requireSameGame(request.game(), room.game());
        var defaults = defaultTerms.find(room.game(), room.map());
        var all = roomTerms.findAll(me.roomId());
        var before = visible(me.roomId(), all, room.game());

        // 방을 잠갔으므로 확인하고 저장하는 사이에 같은 용어가 새로 생기지 않는다.
        var existing = find(before, key);

        if (request.oldTranslations() != null) {
            var seen = toCodes(request.oldTranslations());
            var current = merge(defaults, before).get(key);
            Map<String, String> applied = current == null ? Map.of() : current.translations();
            Map<String, String> inRoom = existing.map(RoomTerm::translations).orElse(Map.of());
            if (changedSince(seen, translations.keySet(), applied, inRoom)) {
                throw new ApiException(ErrorCode.TERM_CONFLICT);
            }
        }

        // 쓰는 곳을 보내지 않으면 새 용어는 지금 게임에서만 쓰고, 있던 용어는 그대로 둔다.
        // 게임을 고르지 않은 방에서 지금 게임으로 묶으면, 게임을 고른 뒤 숨어서 다시 꺼낼 수 없다.
        // 사람을 부르는 말은 게임이 바뀌어도 그대로다.
        boolean allGames =
                aliasOf != null
                        || room.game().equals(Games.NOT_CHOSEN)
                        || (request.allGames() != null
                                ? request.allGames()
                                : existing.filter(term -> term.game() == null).isPresent());
        var game = allGames ? null : room.game();
        var meaning = request.meaning() == null ? null : request.meaning().strip();
        RoomTerm saved;
        if (existing.isEmpty()) {
            saved =
                    roomTerms.insert(
                            me.roomId(),
                            me.participantId(),
                            new TermEntry(
                                    game, sourceText, sourceLang, meaning, translations, aliasOf));
        } else {
            var old = existing.get();
            // 이 게임의 용어를 모두 쓰게 바꾸면, 그동안 이 용어에 가려져 있던 모든 게임용 용어를 대신한다.
            // 별명을 용어로 바꾸면, 별명에 가려져 있던 이 게임의 용어를 대신한다. 남겨 두면 방금 저장한 것이 거꾸로 가려진다.
            var uncovers = old.aliasOf() != null && aliasOf == null;
            var replaced =
                    all.stream()
                            .filter(term -> !term.termId().equals(old.termId()))
                            .filter(term ->
                                    Objects.equals(term.game(), game)
                                            || uncovers && room.game().equals(term.game()))
                            .filter(term -> Key.of(term.entry()).equals(key))
                            .toList();
            // 지우는 용어에만 있던 번역과 뜻은 옮겨 담는다. 화면에 나오지 않던 것이라 사용자는 사라진 줄 모른다.
            var kept = new HashMap<String, String>();
            // 별명의 번역은 닉네임이라, 별명이 아닌 용어로 바꾸면 쓸 수 없다.
            replaced.stream()
                    .filter(term -> term.aliasOf() == null)
                    .forEach(term -> kept.putAll(term.translations()));
            if (old.aliasOf() == null) kept.putAll(old.translations());
            kept.putAll(translations);
            var keptMeaning =
                    meaning == null && old.meaning() == null
                            ? replaced.stream()
                                    .map(RoomTerm::meaning)
                                    .filter(Objects::nonNull)
                                    .findFirst()
                                    .orElse(null)
                            : meaning;
            replaced.forEach(term -> roomTerms.delete(term.termId()));
            saved = roomTerms.update(old.termId(), game, keptMeaning, kept, aliasOf);
        }
        publish(me.roomId(), room);

        return new Registered(toResponse(saved), existing.isEmpty());
    }

    private TermEntry.@Nullable AliasOwner findAliasOwner(
            String roomId, RegisterTermRequest request) {
        if (request.aliasParticipantId() == null) return null;
        // 닉네임으로 채울 번역을 화면이 따로 보냈다면 별명과 용어를 헷갈린 것이다.
        if (!request.translations().isEmpty()) throw new ApiException(ErrorCode.INVALID_REQUEST);
        return participation.findIdentities(roomId).stream()
                .filter(it -> it.participantId().equals(request.aliasParticipantId()))
                .findFirst()
                .map(it -> new TermEntry.AliasOwner(it.nickname(), it.userId()))
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    /** 방에서 고친 용어를 지워 다음 발화부터 기본 용어를 쓰게 한다. 저장과 같이 워커가 읽는 용어집을 바꾸지 못하면 삭제도 취소한다. */
    @Transactional
    TermResponse delete(RoomParticipant me, String termId, String token) {
        var room = lockRoom(me, token);
        var term =
                roomTerms
                        .find(me.roomId(), termId)
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!term.createdBy().equals(me.participantId())
                && !participation.isHost(me.roomId(), me.participantId())) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        // 화면에서는 숨은 용어를 지울 수 없다. 지우려는 사이 방장이 게임을 바꾼 것이다.
        if (visible(me.roomId(), room.game()).stream()
                .noneMatch(it -> it.termId().equals(termId))) {
            throw new ApiException(ErrorCode.ROOM_GAME_CHANGED);
        }

        roomTerms.delete(termId);
        publish(me.roomId(), room);
        return toResponse(term);
    }

    /** 저장한 용어집의 용어를 방에 복사한다. 같은 말이 방에 있으면 방의 것을 남긴다. */
    @Transactional
    LoadGlossarySetResponse addAll(RoomParticipant me, List<TermEntry> terms, String token) {
        var room = lockRoom(me, token);
        if (!participation.isHost(me.roomId(), me.participantId())) {
            throw new ApiException(ErrorCode.FORBIDDEN);
        }
        var inRoom =
                roomTerms.findAll(me.roomId()).stream()
                        .collect(Collectors.groupingBy(term -> Key.of(term.entry())));
        var added = new ArrayList<TermEntry>();
        for (var term : terms) {
            var same = inRoom.getOrDefault(Key.of(term), List.of());
            if (same.stream().anyMatch(it -> covers(it.game(), term.game(), room.game()))) continue;
            roomTerms.insert(me.roomId(), me.participantId(), term);
            added.add(term);
        }
        if (!added.isEmpty()) publish(me.roomId(), room);
        var hidden = added.stream().filter(term -> !sharesGame(term.game(), room.game())).count();
        return new LoadGlossarySetResponse(added.size(), terms.size() - added.size(), (int) hidden);
    }

    /** 방의 게임이나 맵을 바꾼 트랜잭션 안에서 부른다. 워커가 읽는 게임과 용어집을 함께 바꾸지 못하면 방도 바꾸지 않는다. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void onGameChanged(String roomId, String game, @Nullable String map) {
        publish(roomId, new RoomTerms.Room(game, map));
    }

    /**
     * 사라진 방 상태를 다시 만들 때 부른다. 지금 게임의 기본 용어와 방 용어로 첫 용어집을 다시 저장하고 그 번호를 돌려준다.
     *
     * <p>남아 있는 첫 용어집은 방을 만들 때의 게임으로 만든 것이라, 그대로 쓰면 바꾼 게임과 어긋난다. 방을 잠근 채로, 방 상태를 저장하기 전에 부른다.
     */
    public int restoreFirst(String roomId) {
        return snapshots.saveFirst(roomId, termsFor(roomId, findRoom(roomId)));
    }

    private void publish(String roomId, RoomTerms.Room room) {
        snapshots.publishNext(roomId, room, termsFor(roomId, room));
    }

    /** 워커가 읽을 용어. 기본 용어에 지금 게임에서 쓰는 방 용어를 합친다. */
    private List<SnapshotTerm> termsFor(String roomId, RoomTerms.Room room) {
        var merged =
                merge(defaultTerms.find(room.game(), room.map()), visible(roomId, room.game()));
        return List.copyOf(merged.values());
    }

    /** 같은 말이 모든 게임용과 이 게임용으로 다 있으면 이 게임의 것만 남긴다. 별명은 모든 게임에서 쓰므로 다른 것에 가려지지 않는다. */
    private static List<RoomTerm> ofGame(List<RoomTerm> terms, String game) {
        var aliases = keys(terms, term -> term.aliasOf() != null);
        var ofGame = keys(terms, term -> game.equals(term.game()));
        return terms.stream()
                .filter(term -> sharesGame(term.game(), game))
                .filter(term -> {
                    var key = Key.of(term.entry());
                    if (aliases.contains(key)) return term.aliasOf() != null;
                    return term.game() != null || !ofGame.contains(key);
                })
                .toList();
    }

    private static Set<Key> keys(List<RoomTerm> terms, Predicate<RoomTerm> which) {
        return terms.stream()
                .filter(which)
                .map(term -> Key.of(term.entry()))
                .collect(Collectors.toSet());
    }

    /**
     * 방에 있는 같은 말이 불러올 용어를 대신하는지 본다.
     *
     * <p>모든 게임용을 불러올 때 방의 것이 다른 게임용이면 지금 게임에는 쓸 용어가 없으므로 넣는다.
     */
    private static boolean covers(
            @Nullable String inRoom, @Nullable String loaded, String roomGame) {
        return inRoom == null || inRoom.equals(loaded == null ? roomGame : loaded);
    }

    /** null 은 모든 게임이라는 뜻이다. */
    private static boolean sharesGame(@Nullable String one, @Nullable String other) {
        return one == null || other == null || one.equals(other);
    }

    /** 방을 잠그고 아직 참여 중인지 확인한다. 이 뒤로 트랜잭션이 끝날 때까지 다른 사람은 이 방의 용어를 바꾸지 못한다. */
    private RoomTerms.Room lockRoom(RoomParticipant me, String token) {
        var room = lockRoom(me);
        // 방 잠금을 기다리는 동안 다른 탭에서 복귀하면 참여자 ID는 같아도 이전 토큰은 무효다.
        if (tokens.find(token).filter(me::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        return room;
    }

    private RoomTerms.Room lockRoom(RoomParticipant me) {
        var room =
                roomTerms
                        .lockRoom(me.roomId())
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        requireActive(me);
        return room;
    }

    /** 퇴장할 때 토큰을 바로 지우지 못했을 수 있다. 이미 나간 사람은 용어 기능을 쓰지 못하게 한다. */
    private void requireActive(RoomParticipant me) {
        if (!participation.isActive(me.roomId(), me.participantId())) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
    }

    /**
     * 화면이 본 번역이 바뀌었거나, 고치려는 언어의 번역을 그사이 방에서 넣었는지 본다.
     *
     * <p>목록은 방에서 넣은 번역만 준다. 화면이 보지 못한 기본 번역은 그사이 바뀐 것이 아니므로 다르다고 거절하지 않는다.
     */
    private static boolean changedSince(
            Map<String, String> seen,
            Set<String> editing,
            Map<String, String> applied,
            Map<String, String> inRoom) {
        return seen.entrySet().stream()
                        .anyMatch(old -> !old.getValue().equals(applied.get(old.getKey())))
                || editing.stream()
                        .anyMatch(lang -> !seen.containsKey(lang) && inRoom.containsKey(lang));
    }

    /** 방 용어가 기본 용어를 이긴다. 방에서 고치지 않은 언어는 기본 용어의 번역을 그대로 쓴다. */
    private static Map<Key, SnapshotTerm> merge(
            List<SnapshotTerm> defaults, List<RoomTerm> roomTerms) {
        var merged = new LinkedHashMap<Key, SnapshotTerm>();
        for (var term : defaults) {
            merged.put(Key.of(term.sourceLang(), term.sourceText()), term);
        }
        for (var term : roomTerms) {
            var key = Key.of(term.entry());
            var translations = new HashMap<String, String>();
            if (merged.containsKey(key)) {
                translations.putAll(merged.get(key).translations());
            }
            translations.putAll(term.translations());
            merged.put(
                    key,
                    new SnapshotTerm(
                            term.termId(),
                            "ROOM",
                            term.sourceText(),
                            term.sourceLang(),
                            translations));
        }
        return merged;
    }

    private static TermResponse toResponse(RoomTerm term) {
        return new TermResponse(
                term.termId(),
                term.sourceText(),
                lang(term.sourceLang()),
                term.meaning(),
                toLangs(term.translations()),
                term.aliasOf() == null ? null : term.aliasOf().nickname(),
                term.game() == null,
                term.createdBy());
    }

    static GlossarySetTermsResponse.SetTerm toSetTerm(TermEntry term) {
        return new GlossarySetTermsResponse.SetTerm(
                term.sourceText(),
                lang(term.sourceLang()),
                term.meaning(),
                toLangs(term.translations()),
                term.aliasOf() == null ? null : term.aliasOf().nickname());
    }

    private static Map<Lang, String> toLangs(Map<String, String> translations) {
        var langs = new LinkedHashMap<Lang, String>();
        translations.forEach((lang, text) -> langs.put(lang(lang), text));
        return langs;
    }

    /** 번역이 null 이면 빈 글자로 바꿔 입력 검사에서 함께 거른다. */
    private static Map<String, String> toCodes(Map<Lang, String> translations) {
        var codes = new HashMap<String, String>();
        translations.forEach(
                (lang, text) -> codes.put(code(lang), text == null ? "" : text.strip()));
        return codes;
    }

    private static String code(Lang lang) {
        return lang.name().toLowerCase(Locale.ROOT);
    }

    private static Lang lang(String code) {
        return Lang.valueOf(code.toUpperCase(Locale.ROOT));
    }
}
