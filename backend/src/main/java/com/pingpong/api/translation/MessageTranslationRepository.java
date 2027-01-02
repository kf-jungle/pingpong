package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import com.pingpong.api.profile.MemberAccounts;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 번역할 글과 그 앞뒤 글, 만들어 둔 번역을 읽고 쓴다. */
@Repository
class MessageTranslationRepository {

    /** 지금 안내에 AI 처리를 동의한 사람의 글만 밖으로 보내고, 만들어 둔 번역도 그때만 보인다. 한 번도 답하지 않은 사람은 null 이다. */
    private static final String AUTHOR_CONSENTS =
            "coalesce(u.ai_processing_consent AND u.ai_processing_version = :notice, false)";

    /**
     * 번역을 보여 줄 수 있는 글 하나.
     *
     * @param done 지금 원문으로 만든 답이 있다
     * @param translation 답이 있는데 비어 있으면 이미 읽는 사람의 언어로 쓴 글이다
     */
    record Item(String messageId, boolean done, @Nullable String translation) {

        // 로그에 찍혀도 대화 내용이 남지 않게 한다.
        @Override
        public String toString() {
            return "Item[messageId=" + messageId + "]";
        }
    }

    /**
     * 채널에 올라온 글 하나.
     *
     * @param text 보낼 수 없는 글이면 빈 글자
     * @param writerLang 작성자가 설정한 언어. 실제로 쓴 언어와 다를 수 있다
     * @param sendable AI 에 보내도 되는 글. 초대·환영 글과 동의하지 않은 사람의 글은 아니다
     * @param done 이 언어로 만든 답이 이미 있다
     */
    record Line(
            String messageId,
            long seq,
            String authorId,
            String text,
            Lang writerLang,
            Instant postedAt,
            boolean sendable,
            boolean done) {

        // 로그에 찍혀도 대화 내용이 남지 않게 한다.
        @Override
        public String toString() {
            return "Line[messageId=" + messageId + "]";
        }
    }

    /** 채널이 속한 서버. DM 에는 서버가 없고, 서버는 대표 게임을 고르지 않았을 수 있다. */
    record Server(@Nullable String serverId, @Nullable String game) {}

    private final JdbcClient db;

    MessageTranslationRepository(JdbcClient db) {
        this.db = db;
    }

    /** 이 채널에 있는 글 중에서 찾는다. 읽는 사람이 쓴 글, 지운 글, 초대·환영 글, 동의하지 않은 사람의 글은 빠진다. */
    List<Item> find(
            String readerId, String channelId, Collection<String> messageIds, Lang lang) {
        return db.sql(
                        """
                        SELECT m.message_id, t.message_id IS NOT NULL AS done, t.body AS translation
                        FROM messages m
                        JOIN users u ON u.user_id = m.author_id
                        LEFT JOIN message_translations t ON t.message_id = m.message_id AND t.lang = :lang
                        WHERE m.channel_id = :channel AND m.message_id IN (:ids)
                          AND m.author_id <> :reader AND m.message_type = 'TEXT' AND m.deleted_at IS NULL AND\s\
                        """
                                + AUTHOR_CONSENTS)
                .param("lang", key(lang))
                .param("channel", channelId)
                .param("ids", messageIds)
                .param("reader", readerId)
                .param("notice", MemberAccounts.NOTICE_VERSION)
                .query(Item.class)
                .list();
    }

    /** 글마다 앞뒤로 이어진 글까지 올라온 순서대로 읽는다. 지운 글은 없는 것으로 보고, 보낼 수 없는 글은 본문 없이 자리만 남긴다. */
    List<Line> around(String channelId, Collection<String> messageIds, Lang lang) {
        return db.sql(
                        """
                        WITH near AS (
                            SELECT n.message_id FROM messages target CROSS JOIN LATERAL (
                                (SELECT message_id FROM messages
                                 WHERE channel_id = target.channel_id AND deleted_at IS NULL
                                   AND channel_seq <= target.channel_seq
                                 ORDER BY channel_seq DESC LIMIT :before)
                                UNION ALL
                                (SELECT message_id FROM messages
                                 WHERE channel_id = target.channel_id AND deleted_at IS NULL
                                   AND channel_seq > target.channel_seq
                                 ORDER BY channel_seq LIMIT :after)
                            ) n
                            WHERE target.channel_id = :channel AND target.message_id IN (:ids)
                        ), line AS (
                            SELECT m.*, m.message_type = 'TEXT' AND %s AS sendable
                            FROM messages m JOIN users u ON u.user_id = m.author_id
                            WHERE m.message_id IN (SELECT message_id FROM near) AND m.deleted_at IS NULL
                        )
                        SELECT message_id, channel_seq, author_id, lang, created_at, sendable,
                               CASE WHEN sendable THEN body ELSE '' END AS body,
                               EXISTS (SELECT 1 FROM message_translations t
                                       WHERE t.message_id = line.message_id AND t.lang = :lang) AS done
                        FROM line ORDER BY channel_seq
                        """
                                .formatted(AUTHOR_CONSENTS))
                .param("before", ChatFlow.LINES_BEFORE)
                .param("after", ChatFlow.LINES_AFTER)
                .param("channel", channelId)
                .param("ids", messageIds)
                .param("lang", key(lang))
                .param("notice", MemberAccounts.NOTICE_VERSION)
                .query((rs, row) ->
                        new Line(
                                rs.getString("message_id"),
                                rs.getLong("channel_seq"),
                                rs.getString("author_id"),
                                rs.getString("body"),
                                Lang.valueOf(rs.getString("lang").toUpperCase(Locale.ROOT)),
                                rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                                rs.getBoolean("sendable"),
                                rs.getBoolean("done")))
                .list();
    }

    Server findServer(String channelId) {
        return db.sql(
                        """
                        SELECT c.server_id, s.game
                        FROM channels c LEFT JOIN servers s ON s.server_id = c.server_id
                        WHERE c.channel_id = ?
                        """)
                .param(channelId)
                .query(Server.class)
                .optional()
                .orElse(new Server(null, null));
    }

    /**
     * 번역하는 동안 글이 그대로일 때만 저장한다.
     *
     * <p>AI 를 기다릴 때는 잠그지 않고, 저장하는 이 순간에만 글과 작성자를 한 줄씩 잠가 원문과 동의를 확인한다. 바로 뒤에 고치거나 지우면 트리거가 저장한 것을 지운다.
     *
     * @param source 번역에 쓴 원문
     * @param translation 이미 그 언어로 쓴 글이면 null
     */
    void save(String messageId, String source, Lang lang, @Nullable String translation) {
        db.sql(
                        """
                        INSERT INTO message_translations (message_id, lang, body)
                        SELECT m.message_id, :lang, CAST(:translation AS text)
                        FROM messages m JOIN users u ON u.user_id = m.author_id
                        WHERE m.message_id = :id AND m.body = :source AND\s\
                        """
                                + AUTHOR_CONSENTS
                                + " FOR SHARE ON CONFLICT DO NOTHING")
                .param("lang", key(lang))
                .param("translation", translation)
                .param("id", messageId)
                .param("source", source)
                .param("notice", MemberAccounts.NOTICE_VERSION)
                .update();
    }

    private static String key(Lang lang) {
        return lang.name().toLowerCase(Locale.ROOT);
    }
}
