package com.pingpong.api.glossary;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 방 용어를 등록하거나 고치고, 그 방의 다음 발화부터 쓰이게 한다. */
@Service
class RoomTermService {

    record Registered(TermResponse term, boolean isNew) {}

    private record Key(String sourceLang, String sourceText) {}

    private final RoomTerms roomTerms;
    private final DefaultTerms defaultTerms;
    private final RoomGlossarySnapshots snapshots;
    private final RoomParticipation participation;

    RoomTermService(
            RoomTerms roomTerms,
            DefaultTerms defaultTerms,
            RoomGlossarySnapshots snapshots,
            RoomParticipation participation) {
        this.roomTerms = roomTerms;
        this.defaultTerms = defaultTerms;
        this.snapshots = snapshots;
        this.participation = participation;
    }

    List<TermResponse> list(String roomId) {
        return roomTerms.findAll(roomId).stream().map(RoomTermService::toResponse).toList();
    }

    /**
     * 워커가 읽는 용어집까지 바꾼 뒤에야 저장을 확정한다. 바꾸지 못하면 DB 저장도 취소하므로, 성공 응답을 받은 용어는 다음 발화부터 쓰인다.
     *
     * <p>기존 용어를 고칠 수 있는 범위({@code glossary_edit})는 아직 바꾸는 기능이 없어 모든 방이 기본값인 전체 허용이다. 그래서 참여자인지만
     * 확인한다.
     */
    @Transactional
    Registered register(RoomParticipant me, RegisterTermRequest request) {
        var key = new Key(code(request.sourceLang()), request.sourceText().strip());
        var translations = toCodes(request.translations());
        if (key.sourceText().isEmpty()
                || translations.isEmpty()
                || translations.containsKey(key.sourceLang())
                || translations.containsValue("")) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }

        var room =
                roomTerms
                        .lockRoom(me.roomId())
                        .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        // 퇴장할 때 토큰을 바로 지우지 못했을 수 있다. 이미 나간 사람은 용어를 바꾸지 못하게 한다.
        if (!participation.isActive(me.roomId(), me.participantId())) {
            throw new ApiException(ErrorCode.ROOM_TOKEN_INVALID);
        }
        var defaults = defaultTerms.find(room.game(), room.map());
        var before = roomTerms.findAll(me.roomId());

        if (request.oldTranslations() != null) {
            var current = merge(defaults, before).get(key);
            var currentTranslations =
                    current == null ? Map.<String, String>of() : current.translations();
            if (!currentTranslations.equals(toCodes(request.oldTranslations()))) {
                throw new ApiException(ErrorCode.TERM_CONFLICT);
            }
        }

        var saved =
                roomTerms.save(
                        me.roomId(),
                        me.participantId(),
                        key.sourceText(),
                        key.sourceLang(),
                        blankToNull(request.meaning()),
                        translations);
        var merged = merge(defaults, roomTerms.findAll(me.roomId()));
        snapshots.publishNext(me.roomId(), List.copyOf(merged.values()));

        var isNew = before.stream().noneMatch(term -> term.termId().equals(saved.termId()));
        return new Registered(toResponse(saved), isNew);
    }

    /** 방 용어가 기본 용어를 이긴다. 방에서 고치지 않은 언어는 기본 용어의 번역을 그대로 쓴다. */
    private static Map<Key, SnapshotTerm> merge(
            List<SnapshotTerm> defaults, List<RoomTerm> roomTerms) {
        var merged = new LinkedHashMap<Key, SnapshotTerm>();
        for (var term : defaults) {
            merged.put(new Key(term.sourceLang(), term.sourceText()), term);
        }
        for (var term : roomTerms) {
            var key = new Key(term.sourceLang(), term.sourceText());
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
        var translations = new LinkedHashMap<Lang, String>();
        term.translations().forEach((lang, text) -> translations.put(lang(lang), text));
        return new TermResponse(
                term.termId(),
                term.sourceText(),
                lang(term.sourceLang()),
                term.meaning(),
                translations,
                term.createdBy());
    }

    /** 번역이 null 이면 빈 글자로 바꿔 입력 검사에서 함께 거른다. */
    private static Map<String, String> toCodes(Map<Lang, String> translations) {
        var codes = new HashMap<String, String>();
        translations.forEach(
                (lang, text) -> codes.put(code(lang), text == null ? "" : text.strip()));
        return codes;
    }

    private static @Nullable String blankToNull(@Nullable String text) {
        return text == null || text.isBlank() ? null : text.strip();
    }

    private static String code(Lang lang) {
        return lang.name().toLowerCase(Locale.ROOT);
    }

    private static Lang lang(String code) {
        return Lang.valueOf(code.toUpperCase(Locale.ROOT));
    }
}
