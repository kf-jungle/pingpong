package com.pingpong.api.glossary;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.auth.RoomTokenService;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 방 용어를 등록하거나 고치거나 지우고, 그 방의 다음 발화부터 반영한다. */
@Service
class RoomTermService {

    record Registered(TermResponse term, boolean isNew) {}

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
        return roomTerms.findAll(me.roomId()).stream().map(RoomTermService::toResponse).toList();
    }

    /**
     * 뜻에 맞는 번역을 만들어 지금 쓰는 번역과 함께 돌려준다. 아무것도 저장하지 않는다.
     *
     * <p>모델을 부르는 동안 방을 잠그지 않는다. 그사이 용어가 바뀌면 저장할 때 {@code TERM_CONFLICT} 로 알게 된다.
     */
    PreviewTermResponse preview(RoomParticipant me, PreviewTermRequest request) {
        var sourceText = request.sourceText().strip();
        var key = Key.of(code(request.sourceLang()), sourceText);
        var meaning = request.meaning().strip();
        if (sourceText.isEmpty()
                || meaning.isEmpty()
                || request.targetLang() == request.sourceLang()) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var room =
                roomTerms
                        .findRoom(me.roomId())
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        var personId =
                participation
                        .findPersonId(me.roomId(), me.participantId())
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));

        var registered = roomTerms.findAll(me.roomId());
        var current = merge(defaultTerms.find(room.game(), room.map()), registered).get(key);
        var oldMeaning =
                registered.stream()
                        .filter(term -> Key.of(term.sourceLang(), term.sourceText()).equals(key))
                        .map(RoomTerm::meaning)
                        .filter(Objects::nonNull)
                        .findFirst()
                        .orElse(null);

        quota.use(personId);
        // 통역 확인 요청은 청자가 들은 언어를 보낸다. 용어집 화면은 아직 한국어와 영어만 오간다.
        var to =
                request.targetLang() != null
                        ? request.targetLang()
                        : request.sourceLang() == Lang.KO ? Lang.EN : Lang.KO;
        var expression =
                translator.translate(sourceText, request.sourceLang(), meaning, to, room.game());
        return new PreviewTermResponse(
                Map.of(to, expression),
                current == null ? Map.of() : toLangs(current.translations()),
                oldMeaning);
    }

    /**
     * 워커가 읽는 용어집까지 바꾼 뒤에야 저장을 확정한다. 바꾸지 못하면 DB 저장도 취소하므로, 성공 응답을 받은 용어는 다음 발화부터 쓰인다.
     *
     * <p>기존 용어를 고칠 수 있는 범위({@code glossary_edit})는 아직 바꾸는 기능이 없어 모든 방이 기본값인 전체 허용이다. 그래서 참여자인지만
     * 확인한다.
     */
    @Transactional
    Registered register(RoomParticipant me, RegisterTermRequest request, String token) {
        var sourceLang = code(request.sourceLang());
        var sourceText = request.sourceText().strip();
        var key = Key.of(sourceLang, sourceText);
        var translations = toCodes(request.translations());
        if (sourceText.isEmpty()
                || translations.isEmpty()
                || translations.containsKey(sourceLang)
                || translations.containsValue("")) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }

        var room = lockRoom(me, token);
        var defaults = defaultTerms.find(room.game(), room.map());
        var before = roomTerms.findAll(me.roomId());

        // 방을 잠갔으므로 확인하고 저장하는 사이에 같은 용어가 새로 생기지 않는다.
        var existing =
                before.stream()
                        .filter(term -> Key.of(term.sourceLang(), term.sourceText()).equals(key))
                        .findFirst();

        if (request.oldTranslations() != null) {
            var seen = toCodes(request.oldTranslations());
            var current = merge(defaults, before).get(key);
            Map<String, String> applied = current == null ? Map.of() : current.translations();
            Map<String, String> inRoom = existing.map(RoomTerm::translations).orElse(Map.of());
            if (changedSince(seen, translations.keySet(), applied, inRoom)) {
                throw new ApiException(ErrorCode.TERM_CONFLICT);
            }
        }

        var meaning = request.meaning() == null ? null : request.meaning().strip();
        var saved =
                existing.isPresent()
                        ? roomTerms.update(existing.get().termId(), meaning, translations)
                        : roomTerms.insert(
                                me.roomId(),
                                me.participantId(),
                                sourceText,
                                sourceLang,
                                meaning,
                                translations);
        var merged = merge(defaults, roomTerms.findAll(me.roomId()));
        snapshots.publishNext(me.roomId(), List.copyOf(merged.values()));

        return new Registered(toResponse(saved), existing.isEmpty());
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

        roomTerms.delete(termId);
        var merged =
                merge(defaultTerms.find(room.game(), room.map()), roomTerms.findAll(me.roomId()));
        snapshots.publishNext(me.roomId(), List.copyOf(merged.values()));
        return toResponse(term);
    }

    /** 방을 잠그고 아직 참여 중인지 확인한다. 이 뒤로 트랜잭션이 끝날 때까지 다른 사람은 이 방의 용어를 바꾸지 못한다. */
    private RoomTerms.Room lockRoom(RoomParticipant me, String token) {
        var room =
                roomTerms
                        .lockRoom(me.roomId())
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        // 방 잠금을 기다리는 동안 다른 탭에서 복귀하면 참여자 ID는 같아도 이전 토큰은 무효다.
        if (tokens.find(token).filter(me::equals).isEmpty()) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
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
            var key = Key.of(term.sourceLang(), term.sourceText());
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
                term.createdBy());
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
