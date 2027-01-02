import { z } from "zod";

export const invitePath = /^\/i\/([A-Za-z0-9_-]+)$/;
export const inviteLink = z.string().refine((url) => {
  // URL 파서가 경로나 역슬래시를 보정하기 전에 서버 원문을 검사한다.
  const parts = /^https?:\/\/([^/\\@?#\s]+)(\/.*)$/i.exec(url);
  return (
    !!parts &&
    !/:0*$/.test(parts[1]) &&
    invitePath.test(parts[2]) &&
    URL.canParse(url)
  );
});
export const roomCode = z.string().regex(/^\d{6}$/);

// 숫자 링크는 서버의 고정 링크와 같은 초대 조회·입장 절차를 거친다.
const shortInvitePath = /^\/(\d{6})$/;
export function inviteCodeFromPath(path: string) {
  return path.startsWith("/i/")
    ? path.slice(3)
    : (shortInvitePath.exec(path)?.[1] ?? null);
}

// 외부 주소에 들어 있는 숫자가 다른 방의 입장 코드로 바뀌지 않게 링크부터 구분한다.
export function normalizeInviteInput(value: string, previous: string) {
  const input = value.trim();
  if (/[/:\\.?#]/.test(input)) {
    const path = input.startsWith(location.origin + "/")
      ? input.slice(location.origin.length)
      : input;
    const route = path.split(/[?#]/, 1)[0];
    const shortCode = shortInvitePath.exec(route)?.[1];
    if (shortCode) return "/i/" + shortCode;
    return invitePath.test(route) ? route : "";
  }
  const digits = input.replace(/\D/g, "");
  // 긴 번호를 임의로 잘라 다른 방을 조회하지 않는다.
  return digits.length > 6 ? previous : digits;
}

export const roomIdSchema = z.string().regex(/^[a-zA-Z0-9_-]+$/);

export const langSchema = z.enum(["ko", "en", "ja", "zh"]);
export type Lang = z.infer<typeof langSchema>;

export const roomParticipantSchema = z
  .object({
    participant_id: roomIdSchema,
    number: z.number().int().positive(),
    nickname: z.string().min(1),
    avatar_url: z.string().max(2048).nullish().catch(null),
    speak_lang: langSchema,
  })
  .transform((v) => ({
    participantId: v.participant_id,
    number: v.number,
    nickname: v.nickname,
    ...(v.avatar_url ? { avatarUrl: v.avatar_url } : {}),
    speakLang: v.speak_lang,
  }));
export type RoomParticipant = z.infer<typeof roomParticipantSchema>;

export const roomInfoSchema = z
  .object({
    name: z.string().min(1),
    game: z.string().min(1),
    map: z.string().nullable(),
    capacity: z.int().min(2).max(10).nullable(),
    visibility: z.enum(["public", "private"]),
    permissions: z.object({
      room_code_view: z.enum(["host", "all"]),
      glossary_edit: z.enum(["host", "all"]),
    }),
    host_participant_id: roomIdSchema,
    voice_channel: z
      .object({
        server_id: roomIdSchema,
        channel_id: roomIdSchema,
        recruitment_title: z.string().nullable(),
        recruitment_game: z.string().nullable().optional(),
      })
      .optional(),
  })
  .refine((v) => v.capacity !== null || !!v.voice_channel)
  .transform((v) => ({
    name: v.name,
    game: v.game,
    map: v.map,
    capacity: v.capacity,
    visibility: v.visibility,
    permissions: {
      roomCodeView: v.permissions.room_code_view,
      glossaryEdit: v.permissions.glossary_edit,
    },
    hostParticipantId: v.host_participant_id,
    ...(v.voice_channel && {
      voiceChannel: {
        serverId: v.voice_channel.server_id,
        channelId: v.voice_channel.channel_id,
        recruitmentTitle: v.voice_channel.recruitment_title,
        recruitmentGame: v.voice_channel.recruitment_game,
      },
    }),
  }));
export type RoomInfo = z.infer<typeof roomInfoSchema>;

export const roomInviteSchema = z
  .object({
    invite_url: inviteLink,
    room_code: roomCode.nullable(),
  })
  .transform((v) => ({
    inviteUrl: v.invite_url,
    roomCode: v.room_code,
  }));
export type RoomInvite = z.infer<typeof roomInviteSchema>;

export const roomSettingsSchema = z
  .object({
    speak_lang: langSchema,
    listen_lang: langSchema,
    interpretation_on: z.boolean(),
    voice_clone_on: z.boolean(),
  })
  .transform((v) => ({
    speakLang: v.speak_lang,
    listenLang: v.listen_lang,
    interpretationOn: v.interpretation_on,
    voiceCloneOn: v.voice_clone_on,
  }));
export type RoomSettings = z.infer<typeof roomSettingsSchema>;

export const interpretationStatusSchema = z.object({
  state: z.enum(["ok", "failed", "recovered"]),
  stage: z.enum(["stt", "translation", "tts", "worker"]).nullable(),
});
export type InterpretationStatus = z.infer<typeof interpretationStatusSchema>;

export const voiceCloneStatusSchema = z
  .object({
    voice_sample_id: z.string().min(1),
    state: z.enum(["collecting", "ready", "failed"]),
    attempt: z.number().int().min(1).max(5),
    reason: z.string().nullable(),
  })
  .transform((v) => ({
    voiceSampleId: v.voice_sample_id,
    state: v.state,
    attempt: v.attempt,
    reason: v.reason,
  }));
export type VoiceCloneStatus = z.infer<typeof voiceCloneStatusSchema>;

export const roomDetailSchema = z
  .object({
    room: roomInfoSchema,
    my_participant_id: roomIdSchema,
    my_session_version: z.int().nonnegative().optional(),
    my_consents: z
      .object({
        ai_processing: z.boolean(),
        voice_sample: z.boolean(),
        transcript: z.boolean(),
      })
      .optional(),
    invite: roomInviteSchema.nullish(),
    participants: z.array(roomParticipantSchema),
    my_settings: roomSettingsSchema,
    interpretation_status: interpretationStatusSchema,
    voice_clone_status: voiceCloneStatusSchema.nullable(),
  })
  .transform((v) => ({
    room: v.room,
    myParticipantId: v.my_participant_id,
    mySessionVersion: v.my_session_version,
    myConsents: v.my_consents && {
      aiProcessing: v.my_consents.ai_processing,
      voiceEnrollment: v.my_consents.voice_sample,
      transcript: v.my_consents.transcript,
    },
    invite:
      v.room.hostParticipantId === v.my_participant_id
        ? (v.invite ?? null)
        : null,
    participants: v.participants,
    mySettings: v.my_settings,
    interpretationStatus: v.interpretation_status,
    voiceCloneStatus: v.voice_clone_status,
  }));
export type RoomDetail = z.infer<typeof roomDetailSchema>;

export const termSchema = z
  .object({
    term_id: z.string().min(1),
    source_text: z.string().min(1),
    source_lang: langSchema,
    meaning: z.string().nullable(),
    translations: z.record(z.string(), z.string()),
    alias_of: z.string().nullable(),
    all_games: z.boolean(),
    created_by: z.string().min(1),
  })
  .transform((v) => ({
    termId: v.term_id,
    sourceText: v.source_text,
    sourceLang: v.source_lang,
    meaning: v.meaning,
    translations: v.translations,
    /** 팀원을 부르는 별명이면 그 사람의 닉네임. 번역도 모두 이 닉네임이다. */
    aliasOf: v.alias_of,
    allGames: v.all_games,
    createdBy: v.created_by,
  }));
export type Term = z.infer<typeof termSchema>;

export const utteranceCheckSchema = z
  .object({
    utterance_id: z.string().min(1),
    lang: langSchema,
    source_lang: langSchema,
    source_text: z.string().min(1),
    back_translation: z.string().min(1),
    expires_at: z.iso.datetime(),
    terms: z.array(
      z.object({
        source_text: z.string().min(1),
        meanings: z.array(z.string().min(1)).min(1),
      }),
    ),
  })
  .transform((v) => ({
    // 같은 말도 들은 언어마다 번역이 달라 따로 확인한다.
    id: v.utterance_id + ":" + v.lang,
    lang: v.lang,
    sourceLang: v.source_lang,
    sourceText: v.source_text,
    backTranslation: v.back_translation,
    expiresAt: Date.parse(v.expires_at),
    terms: v.terms.map((term) => ({
      sourceText: term.source_text,
      meanings: term.meanings,
    })),
  }));
/** 누군가 통역 확인을 요청한 내 말 */
export type UtteranceCheck = z.infer<typeof utteranceCheckSchema>;

/** 문장에서 찾은 방 설정. 문장에 없던 값은 null이다. */
export const draftValuesSchema = z.object({
  name: z.string().trim().min(1),
  game: z.string().nullable(),
  map: z.string().nullable(),
  capacity: z.int().min(2).max(10).nullable(),
  visibility: z.enum(["public", "private"]).nullable(),
});
export type DraftValues = z.infer<typeof draftValuesSchema>;

/** 말이나 글로 한 명령을 이 기기에서 실행하라는 요청 */
export const clientCommandSchema = z.discriminatedUnion("name", [
  z
    .object({
      command_id: z.string().min(1),
      name: z.literal("set_volume"),
      args: z.object({
        target_participant_id: roomIdSchema,
        mode: z.enum(["scale", "set"]),
        value: z.int().nonnegative(),
      }),
    })
    .transform(({ command_id, name, args }) => ({
      commandId: command_id,
      name,
      participantId: args.target_participant_id,
      mode: args.mode,
      value: args.value,
    })),
  z
    .object({
      command_id: z.string().min(1),
      name: z.literal("set_muted"),
      args: z.object({
        target_participant_id: roomIdSchema,
        muted: z.boolean(),
      }),
    })
    .transform(({ command_id, name, args }) => ({
      commandId: command_id,
      name,
      participantId: args.target_participant_id,
      muted: args.muted,
    })),
  z
    .object({
      command_id: z.string().min(1),
      name: z.literal("set_original_audio"),
      args: z.object({ lang: langSchema, on: z.boolean() }),
    })
    .transform(({ command_id, name, args }) => ({
      commandId: command_id,
      name,
      ...args,
    })),
  z
    .object({
      command_id: z.string().min(1),
      name: z.literal("set_listen_lang"),
      args: z.object({ listen_lang: langSchema }),
    })
    .transform(({ command_id, name, args }) => ({
      commandId: command_id,
      name,
      listenLang: args.listen_lang,
    })),
  z
    .object({
      command_id: z.string().min(1),
      name: z.literal("create_room"),
      args: draftValuesSchema,
    })
    .transform(({ command_id, name, args }) => ({
      commandId: command_id,
      name,
      draft: args,
    })),
]);
export type ClientCommand = z.infer<typeof clientCommandSchema>;

/** 명령의 결과나 되묻는 질문. 입력창에서 낸 명령은 HTTP 응답도 이 모양이다. */
export const agentReplySchema = z
  .object({
    command_id: z.string().min(1),
    state: z.enum([
      "done",
      "clarifying",
      "needs_confirm",
      "rejected",
      "cancelled",
      "failed",
    ]),
    name: z.string().nullable(),
    values: z.record(z.string(), z.unknown()).nullable(),
    code: z.string().nullable(),
    text: z.string().nullable(),
  })
  .transform(({ command_id, ...reply }) => ({
    commandId: command_id,
    ...reply,
  }));
export type AgentReply = z.infer<typeof agentReplySchema>;

const asked = { command_id: z.string().min(1), text: z.string().min(1) };
/** 실행해도 되는지 묻는 명령. 용어는 번역이 만들어지면 같은 `command_id`로 다시 온다. */
export const agentConfirmSchema = z
  .discriminatedUnion("name", [
    z.object({
      ...asked,
      name: z.literal("upsert_room_glossary"),
      values: z
        .object({
          source_text: z.string().min(1),
          old_meaning: z.string().nullable(),
          new_meaning: z.string().min(1),
          translations: z.record(z.string(), z.string()).nullable(),
        })
        .transform((v) => ({
          sourceText: v.source_text,
          oldMeaning: v.old_meaning,
          newMeaning: v.new_meaning,
          translations: v.translations,
        })),
    }),
    z.object({
      ...asked,
      name: z.literal("create_room"),
      values: draftValuesSchema,
    }),
    z.object({
      ...asked,
      name: z.literal("invite_friend"),
      values: z.object({ nickname: z.string().min(1), tag: z.string() }),
    }),
    z.object({
      ...asked,
      name: z.literal("remove_participant"),
      values: z
        .object({
          participant_id: roomIdSchema,
          nickname: z.string().min(1),
          changes_invite: z.boolean(),
        })
        .transform((v) => ({
          nickname: v.nickname,
          changesInvite: v.changes_invite,
        })),
    }),
    z.object({
      ...asked,
      name: z.literal("change_game"),
      values: z
        .object({
          old_game: z.string().nullable(),
          new_game: z.string().min(1),
        })
        .transform((v) => ({ oldGame: v.old_game, newGame: v.new_game })),
    }),
  ])
  .transform(({ command_id, ...confirm }) => ({
    commandId: command_id,
    ...confirm,
  }));
export type AgentConfirm = z.infer<typeof agentConfirmSchema>;

export const roomWsEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("auth.ok"),
    data: z
      .object({
        room_id: z.string().min(1),
        participant_id: roomIdSchema,
      })
      .transform((v) => ({
        roomId: v.room_id,
        participantId: v.participant_id,
      })),
  }),
  z.object({
    type: z.literal("auth.error"),
    data: z.object({
      code: z.string().min(1),
      message: z.string(),
    }),
  }),
  z.object({
    type: z.literal("participant.joined"),
    data: z.object({
      participant: roomParticipantSchema,
      count: z.number().int().nonnegative(),
    }),
  }),
  z.object({
    type: z.literal("participant.updated"),
    data: z.object({
      participant: roomParticipantSchema,
      count: z.number().int().nonnegative(),
    }),
  }),
  z.object({
    type: z.literal("participant.left"),
    data: z
      .object({
        participant_id: roomIdSchema,
        count: z.number().int().nonnegative(),
        reason: z.enum(["left", "removed"]),
      })
      .transform((v) => ({
        participantId: v.participant_id,
        count: v.count,
        reason: v.reason,
      })),
  }),
  z.object({
    type: z.literal("room.updated"),
    data: z.object({
      room: roomInfoSchema,
    }),
  }),
  z.object({
    type: z.literal("glossary.updated"),
    data: z.object({
      action: z.enum(["upsert", "delete", "reload"]),
      term: termSchema.nullable(),
    }),
  }),
  z.object({
    type: z.literal("interpretation.status"),
    data: interpretationStatusSchema,
  }),
  z.object({
    type: z.literal("voice_clone.status"),
    data: voiceCloneStatusSchema,
  }),
  z.object({
    type: z.literal("utterance.reported"),
    data: utteranceCheckSchema,
  }),
  z.object({
    type: z.literal("client.command"),
    data: clientCommandSchema,
  }),
  z.object({
    type: z.literal("agent.reply"),
    data: agentReplySchema,
  }),
  z.object({
    type: z.literal("agent.confirm_request"),
    data: agentConfirmSchema,
  }),
]);
export type RoomWsEvent = z.infer<typeof roomWsEventSchema>;

/** 서버에서 받은 원시 JSON 문자열을 검증하고 내부 camelCase 타입으로 바꾼다. */
export function parseRoomWsEvent(raw: unknown): RoomWsEvent | null {
  if (typeof raw !== "string") return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = roomWsEventSchema.safeParse(decoded);
  return parsed.success ? parsed.data : null;
}
