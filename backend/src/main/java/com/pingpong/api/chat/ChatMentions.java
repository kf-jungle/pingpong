package com.pingpong.api.chat;

import com.pingpong.api.common.error.ApiException;
import com.pingpong.api.common.error.ErrorCode;
import com.pingpong.api.server.ChannelAccess;
import com.pingpong.api.server.ChannelPermission;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
public class ChatMentions {
    private static final Pattern CODE = Pattern.compile("```[\\s\\S]*?```|`[^`\\n]+`");
    private static final Pattern ROLE = Pattern.compile("<@&([a-zA-Z0-9_-]+)>");
    private static final Pattern EVERYONE = Pattern.compile("(?<![\\w@])@everyone(?![\\w])");
    private final JdbcClient db;
    private final ChannelAccess access;

    ChatMentions(JdbcClient db, ChannelAccess access) {
        this.db = db;
        this.access = access;
    }

    public static boolean personal(String text, String user) {
        return CODE.matcher(text).replaceAll(" ").contains("<@" + user + ">");
    }

    Set<String> audience(String user, String channel, String text) {
        String clean = CODE.matcher(text).replaceAll(" ");
        if (EVERYONE.matcher(clean).find()
                && db.sql(
                                """
                                SELECT 1 FROM channels c JOIN servers s USING(server_id)
                                WHERE channel_id=? AND NOT s.allow_everyone AND s.owner_user_id<>?
                                """)
                        .params(channel, user)
                        .query(Integer.class)
                        .optional()
                        .isPresent()) throw new ApiException(ErrorCode.FORBIDDEN);
        Set<String> roles =
                ROLE.matcher(clean).results().map(r -> r.group(1)).collect(Collectors.toSet());
        if (roles.isEmpty()) return Set.of();
        var members =
                db.sql(
                                """
                                SELECT DISTINCT a.user_id FROM channels c JOIN server_custom_role_assignments a USING(server_id)
                                WHERE c.channel_id=:channel AND a.role_id IN (:roles)
                                """)
                        .param("channel", channel)
                        .param("roles", roles)
                        .query(String.class)
                        .list();
        return members.stream()
                .filter(id -> !id.equals(user) && access.can(id, channel, ChannelPermission.READ))
                .collect(Collectors.toSet());
    }

    void save(String id, Set<String> audience) {
        if (!audience.isEmpty())
            db.sql("UPDATE messages SET role_audience=? WHERE message_id=?")
                    .param((Object) audience.toArray(String[]::new))
                    .param(id)
                    .update();
    }
}
