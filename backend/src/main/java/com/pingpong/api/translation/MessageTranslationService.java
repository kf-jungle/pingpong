package com.pingpong.api.translation;

import com.pingpong.api.common.AiQuota;
import com.pingpong.api.common.Lang;
import com.pingpong.api.glossary.ChatTerms;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import com.pingpong.api.translation.MessageTranslationRepository.Item;
import com.pingpong.api.translation.MessageTranslationRepository.Line;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** 채팅 글을 읽는 사람의 언어로 번역한다. 한 번 만든 번역은 저장해 같은 언어로 읽는 사람이 함께 쓴다. */
@Service
class MessageTranslationService {

    private static final Logger log = LoggerFactory.getLogger(MessageTranslationService.class);

    /** AI 가 답하지 않을 때 포기하는 8초보다 길고, 웹이 응답을 포기하는 10초보다 짧다. */
    private static final Duration WAIT = Duration.ofSeconds(9);

    /** 원문까지 같아야 같은 글이다. 그사이 고친 글을 읽은 사람이 옛 글의 번역을 기다리지 않는다. */
    private record Key(String messageId, Lang lang, String text) {}

    /**
     * 한 사람이 시작한 번역 한 묶음.
     *
     * @param ended 끝나면 이 사람의 오늘 횟수가 모자라 AI 에 묻지 못한 글을 알린다
     */
    private record Job(
            String userId,
            String channelId,
            Lang lang,
            List<Key> keys,
            CompletableFuture<Set<String>> ended) {}

    private final ChannelAccess access;
    private final MessageTranslationRepository translations;
    private final MessageTranslator translator;
    private final ChatTerms terms;
    private final AiQuota quota;

    // 여러 사람이 같은 글을 동시에 열어도 AI 를 한 번만 부른다. 서버가 여러 대면 대마다 한 번씩 부르고 먼저 저장한 것을 쓴다.
    private final ConcurrentMap<Key, CompletableFuture<Set<String>>> running =
            new ConcurrentHashMap<>();
    // 글이 몰리거나 AI 가 느려져도 다른 기능이 쓸 스레드와 DB 연결을 모두 차지하지 않게 한다.
    private final ThreadPoolExecutor workers =
            new ThreadPoolExecutor(
                    16,
                    16,
                    0,
                    TimeUnit.SECONDS,
                    new ArrayBlockingQueue<>(200),
                    Thread.ofPlatform().name("chat-translation-", 0).daemon(true).factory());

    MessageTranslationService(
            ChannelAccess access,
            MessageTranslationRepository translations,
            MessageTranslator translator,
            ChatTerms terms,
            AiQuota quota) {
        this.access = access;
        this.translations = translations;
        this.translator = translator;
        this.terms = terms;
        this.quota = quota;
    }

    /**
     * 요청한 순서대로 글마다 한 건씩 답한다.
     *
     * <p>방금 받은 AI 의 답을 바로 돌려주지 않는다. 기다리는 사이 글을 고치거나 지웠을 수 있어 지금 저장된 번역만 다시 읽는다.
     */
    List<MessageTranslationResponse> translate(
            String userId, String channelId, List<String> messageIds, Lang lang) {
        access.require(userId, channelId, ChannelPermission.READ);
        var items = translations.find(userId, channelId, messageIds, lang);
        var missing =
                items.stream()
                        .filter(Predicate.not(Item::done))
                        .map(Item::messageId)
                        .collect(Collectors.toSet());
        var limited = Set.<String>of();
        if (!missing.isEmpty()) {
            limited = translateMissing(userId, channelId, missing, lang);
            items = translations.find(userId, channelId, messageIds, lang);
            access.require(userId, channelId, ChannelPermission.READ);
        }
        var current =
                items.stream().collect(Collectors.toMap(Item::messageId, Function.identity()));
        var overLimit = limited;
        return messageIds.stream()
                .map(id -> answer(id, current.get(id), overLimit.contains(id)))
                .toList();
    }

    private static MessageTranslationResponse answer(
            String messageId, @Nullable Item item, boolean limited) {
        if (item != null && item.translation() != null) {
            return new MessageTranslationResponse(
                    messageId, TranslationStatus.OK, item.translation());
        }
        var status =
                item == null || item.done()
                        ? TranslationStatus.SKIPPED
                        : limited ? TranslationStatus.LIMITED : TranslationStatus.FAILED;
        return new MessageTranslationResponse(messageId, status, null);
    }

    /**
     * 번역이 없는 글을 묶음마다 만들고 끝나기를 기다린다. 다른 사람이 만드는 중인 글은 그 작업을 함께 기다린다.
     *
     * @return 이 사람의 오늘 횟수가 모자라 번역하지 못한 글
     */
    private Set<String> translateMissing(
            String userId, String channelId, Set<String> missing, Lang lang) {
        long deadline = System.nanoTime() + WAIT.toNanos();
        var limited = new HashSet<String>();
        var left = missing;
        while (!left.isEmpty() && System.nanoTime() < deadline) {
            var mine = new ArrayList<CompletableFuture<Set<String>>>();
            var others = new ArrayList<CompletableFuture<Set<String>>>();
            for (var burst : ChatFlow.bursts(translations.around(channelId, left, lang), left)) {
                var job =
                        new Job(
                                userId,
                                channelId,
                                lang,
                                new ArrayList<>(),
                                new CompletableFuture<>());
                others.addAll(claim(job, burst));
                if (!job.keys().isEmpty()) {
                    mine.add(job.ended());
                    start(job);
                }
            }
            CompletableFuture.allOf(
                            Stream.concat(mine.stream(), others.stream())
                                    .toArray(CompletableFuture[]::new))
                    .completeOnTimeout(null, deadline - System.nanoTime(), TimeUnit.NANOSECONDS)
                    .join();
            mine.forEach(ended -> limited.addAll(ended.getNow(Set.of())));
            // 먼저 시작한 사람의 횟수가 모자라 못 만든 글은 내 횟수로 다시 시작한다.
            var asked = left;
            left =
                    others.stream()
                            .flatMap(ended -> ended.getNow(Set.of()).stream())
                            .filter(asked::contains)
                            .collect(Collectors.toSet());
        }
        return limited;
    }

    /** 아무도 번역하지 않는 글만 맡고, 이미 번역 중인 글의 작업을 돌려준다. 두 사람이 한 묶음을 나눠 맡지 않게 묶음째 정한다. */
    private List<CompletableFuture<Set<String>>> claim(Job job, List<Line> burst) {
        var others = new ArrayList<CompletableFuture<Set<String>>>();
        synchronized (running) {
            for (var line : burst) {
                var key = new Key(line.messageId(), job.lang(), line.text());
                var other = running.putIfAbsent(key, job.ended());
                if (other == null) job.keys().add(key);
                else others.add(other);
            }
        }
        return others;
    }

    private void start(Job job) {
        try {
            workers.execute(() -> run(job));
        } catch (RejectedExecutionException full) {
            log.warn("채팅 번역 대기열 포화");
            end(job, Set.of());
        }
    }

    private void run(Job job) {
        var limited = Set.<String>of();
        try {
            limited = translateBurst(job);
        } catch (RuntimeException failed) {
            logFailure(failed);
        } finally {
            end(job, limited);
        }
    }

    private void end(Job job, Set<String> limited) {
        job.keys().forEach(key -> running.remove(key, job.ended()));
        job.ended().complete(limited);
    }

    /** 기다리던 사람에게는 저장된 번역이 없어 failed 로 답한다. 예외에 글이 들어 있을 수 있어 종류만 남긴다. */
    private static void logFailure(RuntimeException failed) {
        log.warn("채팅 번역 실패 type={}", failed.getClass().getSimpleName());
    }

    /**
     * 묶음을 한 번에 번역하고, 쓸 수 없는 답을 받은 글만 하나씩 다시 묻는다.
     *
     * @return 오늘 횟수가 모자라 묻지 못한 글
     */
    private Set<String> translateBurst(Job job) {
        var left = new ArrayList<Key>();
        if (!translate(job, job.keys(), left)) return ids(job.keys());
        for (int i = 0; i < left.size(); i++) {
            try {
                if (!translate(job, List.of(left.get(i)), left)) {
                    return ids(left.subList(i, left.size()));
                }
            } catch (RuntimeException failed) {
                // 한 글이 실패해도 나머지 글은 따로 번역할 수 있다.
                logFailure(failed);
            }
        }
        return Set.of();
    }

    private static Set<String> ids(List<Key> keys) {
        return keys.stream().map(Key::messageId).collect(Collectors.toSet());
    }

    /**
     * AI 를 한 번 부르고 쓸 수 있는 번역을 저장한다.
     *
     * <p>차례나 앞선 답을 기다리는 사이 글, 동의, 읽기 권한이 바뀌었을 수 있다. 보내기 직전에 모두 다시 읽는다.
     *
     * @param left 쓸 수 없는 답을 받은 글을 여기에 담는다. 혼자 물은 글은 더 나눌 수 없어 담지 않는다
     * @return 오늘 횟수가 모자라 부르지 않았으면 {@code false}
     */
    private boolean translate(Job job, List<Key> keys, List<Key> left) {
        if (!access.can(job.userId(), job.channelId(), ChannelPermission.READ)) return true;
        var lines = translations.around(job.channelId(), ids(keys), job.lang());
        var burst =
                lines.stream()
                        .filter(it -> it.sendable() && !it.done())
                        .filter(it -> keys.contains(new Key(it.messageId(), job.lang(), it.text())))
                        .toList();
        if (burst.isEmpty()) return true;
        var server = translations.findServer(job.channelId());
        var texts = burst.stream().map(it -> MessageTranslator.hidePrivate(it.text())).toList();
        var words = terms.find(server.serverId(), server.game(), texts, job.lang());
        if (!quota.useTranslation(job.userId())) return false;
        var made =
                translator.translate(
                        burst, ChatFlow.context(lines, burst), words, server.game(), job.lang());
        for (var line : burst) {
            var translation = made.get(line.messageId());
            if (translation != null) {
                translations.save(
                        line.messageId(), line.text(), job.lang(), translation.orElse(null));
            } else if (burst.size() > 1) {
                left.add(new Key(line.messageId(), job.lang(), line.text()));
            }
        }
        return true;
    }

    @PreDestroy
    void close() {
        workers.shutdownNow();
    }
}
