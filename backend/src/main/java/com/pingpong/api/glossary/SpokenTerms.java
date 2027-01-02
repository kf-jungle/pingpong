package com.pingpong.api.glossary;

import com.pingpong.api.auth.RoomParticipant;
import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.room.RoomParticipation;
import com.pingpong.api.websocket.GlossaryAction;
import com.pingpong.api.websocket.RoomEventPublisher;
import java.util.EnumMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.Executors;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/** 말로 고치는 방 용어. 말한 사람이 좋다고 하기 전에는 아무것도 저장하지 않는다. */
@Service
public class SpokenTerms {

    /**
     * 저장해도 되는지 물을 내용
     *
     * @param oldMeaning 지금 방에서 쓰는 뜻. 없으면 null 이다.
     * @param oldTranslations 물을 때의 번역
     * @param inRoom 물을 때 방에 있던 용어. 답을 기다리는 사이 다른 사람이 뜻이나 쓰는 곳만 바꿨어도 덮어쓰지 않게 통째로 비교한다.
     */
    public record Draft(
            String sourceText,
            Lang sourceLang,
            String meaning,
            @Nullable String oldMeaning,
            Map<Lang, String> oldTranslations,
            @Nullable RoomTerm inRoom,
            String game) {}

    private static final int MAX_TEXT = 100;
    private static final int MAX_MEANING = 200;

    private final RoomTermService terms;
    private final TermTranslator translator;
    private final RoomParticipation participation;
    private final AiQuota quota;
    private final RoomEventPublisher events;

    SpokenTerms(
            RoomTermService terms,
            TermTranslator translator,
            RoomParticipation participation,
            AiQuota quota,
            RoomEventPublisher events) {
        this.terms = terms;
        this.translator = translator;
        this.participation = participation;
        this.quota = quota;
        this.events = events;
    }

    /** 번역에 쓸 하루 횟수도 여기서 센다. 모자라면 묻기 전에 알 수 있다. */
    public Draft draft(RoomParticipant me, String sourceText, Lang sourceLang, String meaning) {
        if (sourceText.length() > MAX_TEXT || meaning.length() > MAX_MEANING) {
            throw new ApiException(ErrorCode.INVALID_REQUEST);
        }
        var personId =
                participation
                        .findPersonId(me.roomId(), me.participantId())
                        .orElseThrow(() -> new ApiException(ErrorCode.ROOM_TOKEN_INVALID));
        for (var to : Lang.values()) {
            if (to != sourceLang) quota.use(personId);
        }
        var current = terms.findCurrent(me.roomId(), sourceText, sourceLang);
        return new Draft(
                sourceText,
                sourceLang,
                meaning,
                current.meaning(),
                current.translations(),
                current.inRoom(),
                current.game());
    }

    /** 나중에 다른 언어를 쓰는 사람이 들어와도 쓸 수 있게 나머지 언어를 모두 만든다. 하나라도 실패하면 저장하지 않는다. */
    public Map<Lang, String> translate(Draft draft) {
        var calls = new EnumMap<Lang, CompletableFuture<String>>(Lang.class);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (var to : Lang.values()) {
                if (to == draft.sourceLang()) continue;
                calls.put(
                        to,
                        CompletableFuture.supplyAsync(
                                () ->
                                        translator.translate(
                                                draft.sourceText(),
                                                draft.sourceLang(),
                                                draft.meaning(),
                                                to,
                                                draft.game()),
                                executor));
            }
        }
        var translations = new EnumMap<Lang, String>(Lang.class);
        try {
            calls.forEach((to, call) -> translations.put(to, call.join()));
        } catch (CompletionException ex) {
            throw ex.getCause() instanceof ApiException known ? known : ex;
        }
        return translations;
    }

    /** 저장하면 다음 발화부터 쓰이고, 방의 모든 화면이 용어집을 고친다. */
    public void save(RoomParticipant me, Draft draft, Map<Lang, String> translations) {
        var saved =
                terms.registerSpoken(
                        me,
                        new RegisterTermRequest(
                                draft.sourceText(),
                                draft.sourceLang(),
                                draft.meaning(),
                                translations,
                                draft.oldTranslations(),
                                null,
                                draft.game(),
                                null),
                        draft.inRoom());
        events.publishGlossaryUpdated(me.roomId(), GlossaryAction.UPSERT, saved.term());
    }
}
