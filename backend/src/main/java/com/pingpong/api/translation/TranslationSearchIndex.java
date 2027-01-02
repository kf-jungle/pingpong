package com.pingpong.api.translation;

import com.pingpong.api.common.Lang;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Locale;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** PP-62의 번역 성공 결과만 받는다. 클라이언트가 번역문을 주입할 경로는 없다. */
@Repository
public class TranslationSearchIndex {
    private final JdbcClient db;

    TranslationSearchIndex(JdbcClient db) {
        this.db = db;
    }

    /** 번역 요청 전 읽은 edited_at(없으면 created_at)이 아직 같을 때만 반영한다. */
    @Transactional
    public boolean index(
            String channel, String message, Instant sourceRevision, Lang lang, String text) {
        if (text == null || text.isBlank()) return false;
        return db.sql(
                                """
                                WITH source AS (
                                    SELECT message_id FROM messages WHERE channel_id=? AND message_id=? AND deleted_at IS NULL
                                    AND coalesce(edited_at,created_at)=? AND message_type='TEXT' FOR UPDATE
                                )
                                INSERT INTO message_search_translations(message_id,lang,translated_text)
                                SELECT message_id,?,? FROM source
                                ON CONFLICT (message_id,lang) DO UPDATE SET translated_text=excluded.translated_text
                                """)
                        .params(
                                channel,
                                message,
                                Timestamp.from(sourceRevision),
                                lang.name().toLowerCase(Locale.ROOT),
                                text)
                        .update()
                == 1;
    }
}
