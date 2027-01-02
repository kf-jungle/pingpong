import { z } from "zod";
import { ApiError, createApi, type Transport } from "../../shared/api/client";
import { apiOrigin, sessionFetch } from "../../shared/api/session";
import { prepareEntry } from "../onboarding/consent";
import { entryNoticeBody } from "../onboarding/roomEntryNotice";
import {
  agentReplySchema,
  langSchema as language,
  roomDetailSchema,
  roomInfoSchema,
  type RoomInfo,
  inviteLink as link,
  invitePath,
  roomCode as code,
  roomIdSchema as id,
  roomSettingsSchema,
  type Lang,
  type RoomDetail,
  type RoomSettings,
} from "./roomSchemas";
export { invitePath };
import { beginEntry } from "./entryWarning";

export const games = {
  pubg: "배틀그라운드",
  valorant: "발로란트",
  overwatch2: "오버워치 2",
  lol: "리그 오브 레전드",
  lostark: "로스트아크",
  minecraft: "마인크래프트",
};
/** 서버 음성방은 방장이 고르기 전까지 게임이 없다. */
export const isGameChosen = (key: string) => key !== "voice";
export function gameName(key: string) {
  if (!isGameChosen(key)) return "음성방";
  return Object.hasOwn(games, key) ? games[key as keyof typeof games] : key;
}
export const gameMaps: Partial<
  Record<keyof typeof games, Record<string, string>>
> = { pubg: { erangel: "에란겔" } };
export function mapName(game: string, key: string) {
  const maps: Record<string, string> = Object.hasOwn(gameMaps, game)
    ? (gameMaps[game as keyof typeof games] ?? {})
    : {};
  return Object.hasOwn(maps, key) ? maps[key] : key;
}
export const languages = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  zh: "中文",
};
const room = z.object({
  name: z.string().min(1),
  game: z.string().min(1),
  map: z.string().nullable(),
  capacity: z.int().min(2).max(10),
});
export const invitePreview = room.extend({
  participants: z.int().nonnegative(),
  langs: z.array(language),
});
export type Preview = z.infer<typeof invitePreview>;
export const roomNameLimit = 26;
export const nicknameLimit = 20;

export function nameLengthError(value: string, limit: number) {
  return value.trim().length > limit
    ? `앞뒤 공백을 제외하고 ${limit}자 이내로 입력해 주세요.`
    : "";
}
function invalidName(value: string, limit: number) {
  return (
    !value.trim() || !!nameLengthError(value, limit) || value.includes("\0")
  );
}
const session = z.object({
  room_id: id,
  participant_id: id,
  room_token: z.string().trim().min(1),
  livekit_token: z.string().trim().min(1),
});
function toSession(data: z.infer<typeof session>) {
  return {
    roomId: data.room_id,
    participantId: data.participant_id,
    roomToken: data.room_token,
    livekitToken: data.livekit_token,
  };
}
export type RoomSession = ReturnType<typeof toSession>;
export type FetchRoomDetail = (
  roomId: string,
  roomToken: string,
  signal?: AbortSignal,
) => Promise<RoomDetail>;

export function createRoomApi(transport: Transport = roomTransport) {
  const request = createApi(transport);

  return {
    /** 입장 직후와 WebSocket 재연결 뒤 최신 방 상태(GET /rooms/{room_id})를 조회한다. */
    fetchRoomDetail(
      roomId: string,
      roomToken: string,
      signal?: AbortSignal,
    ): Promise<RoomDetail> {
      return request("R024", roomDetailSchema, {
        params: { room_id: roomId },
        headers: { Authorization: `Bearer ${roomToken}` },
        signal,
      });
    },
  };
}

export const defaultRoomApi = createRoomApi();

const api = createApi(sessionFetch);
// 연결이 돌아와도 창을 닫은 사용자의 요청이 뒤늦게 실행되지 않도록 한다.
export function requireRoomConnection() {
  if (navigator.onLine === false) throw new ApiError("CLIENT_OFFLINE", 0);
}
// 방 토큰으로 인증하는 요청에는 로그인 쿠키를 섞지 않는다.
function roomTransport(path: string, init: RequestInit) {
  return fetch(apiOrigin() + path, { ...init, credentials: "omit" });
}
const roomRequest = createApi(roomTransport);

const publicVoice = z
  .object({
    number: z.int().positive(),
    nickname: z.string().trim().min(1),
    speak_lang: language,
  })
  .transform(({ number, nickname, speak_lang }) => ({
    number,
    nickname,
    speakLang: speak_lang,
  }));

const publicParties = z
  .object({
    items: z.array(
      invitePreview
        .extend({
          invite_code: id.refine((value) => !code.safeParse(value).success),
          voice_participants: z.array(publicVoice).optional(),
        })
        .refine(
          (item) => item.participants > 0 && item.participants < item.capacity,
        )
        .refine(
          ({ participants, voice_participants: voices }) =>
            !voices ||
            (voices.length <= participants &&
              new Set(voices.map((p) => p.number)).size === voices.length),
        )
        .transform(({ invite_code, voice_participants, ...item }) => ({
          ...item,
          inviteCode: invite_code,
          ...(voice_participants && { voiceParticipants: voice_participants }),
        })),
    ),
    next_before: z.string().min(1).nullable(),
  })
  .transform(({ items, next_before }) => ({ items, nextBefore: next_before }));

export function countPublicParties(signal: AbortSignal) {
  requireRoomConnection();
  return api("R023", z.object({ total: z.int().nonnegative() }), {
    query: { sidebar: "true", summary: "true" },
    signal,
  });
}

export function searchPublicParties(
  game: string,
  lang: string,
  before: string | null,
  signal: AbortSignal,
  sidebar = false,
) {
  requireRoomConnection();
  return api("R023", publicParties, {
    query: {
      ...(sidebar && { sidebar: "true", limit: "20" }),
      ...(game && { game }),
      ...(lang && { lang }),
      ...(before && { before }),
    },
    signal,
  });
}

export function updateRoomRecruitment(
  session: RoomSession,
  title: string,
  game?: string,
) {
  requireRoomConnection();
  return roomRequest("R031", roomInfoSchema, {
    params: { room_id: session.roomId },
    headers: { Authorization: "Bearer " + session.roomToken },
    body: { recruitment_title: title, ...(game && { recruitment_game: game }) },
  });
}

export type RoomChange =
  Pick<RoomInfo, "visibility"> | Pick<RoomInfo, "game" | "map">;

export function updateRoom(session: RoomSession, change: RoomChange) {
  requireRoomConnection();
  return roomRequest("R031", roomInfoSchema, {
    params: { room_id: session.roomId },
    headers: { Authorization: "Bearer " + session.roomToken },
    body: change,
  });
}

export function previewInvite(code: string, signal?: AbortSignal) {
  if (!invitePath.test("/i/" + code))
    throw new ApiError("INVITE_NOT_FOUND", 404);
  return api("R025", invitePreview, { params: { code }, signal });
}
// 응답만 유실돼도 서버에서 방 생성, 입장이나 설정 저장이 이미 확정됐을 수 있다.
export function entryOutcomeUnknown(error: unknown) {
  if (!(error instanceof ApiError)) return true;
  // 상태 0은 요청을 보내기 전에 발생한 오류다.
  const { status } = error;
  return (
    status !== 0 &&
    (status < 400 || status === 408 || status === 429 || status >= 500)
  );
}

async function prepareGuestSession() {
  try {
    const response = await sessionFetch("/api/v1/guest-sessions", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 204) return;
  } catch {
    // 세션 발급에 실패하면 방 생성 요청 자체를 보내지 않는다.
  }
  throw new ApiError("SESSION_UNAVAILABLE", 0);
}

export function roomProfile(form: FormData) {
  if (!form.has("terms_accepted") || !form.has("ai_processing"))
    throw new ApiError("CONSENT_REQUIRED", 0);
  const speak = language.safeParse(form.get("speak_lang"));
  const listen = language.safeParse(form.get("listen_lang"));
  if (!speak.success || !listen.success)
    throw new ApiError("INVALID_REQUEST", 0);
  const profile = prepareEntry({
    nickname: String(form.get("nickname") ?? ""),
    speakLang: speak.data,
    listenLang: listen.data,
    termsAccepted: true,
    consent: {
      aiProcessing: true,
      voiceEnrollment: form.has("voice_sample"),
      transcript: form.has("transcript"),
    },
  });
  if (!profile) throw new ApiError("INVALID_REQUEST", 0);
  return profile;
}

export type VoiceTarget = {
  serverId: string;
  channelId: string;
  expectedRoomId?: string;
  fromRecruitment?: boolean;
};
export async function enterRoom(
  form: FormData,
  inviteCode?: string,
  voice?: VoiceTarget,
  requestId?: string,
) {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const profile = roomProfile(form);
  const entry = {
    nickname: profile.nickname,
    speak_lang: profile.speakLang,
    listen_lang: profile.listenLang,
    ...(!voice && entryNoticeBody(profile)),
    consents: {
      ai_processing: profile.consent.aiProcessing,
      voice_sample: profile.consent.voiceEnrollment,
      transcript: profile.consent.transcript,
    },
  };
  if (voice) {
    const body = {
      ...entry,
      ...(voice.expectedRoomId && { expected_room_id: voice.expectedRoomId }),
      from_recruitment: !!voice.fromRecruitment,
    };
    return submitRoomEntry(body, undefined, undefined, voice);
  }
  const body = inviteCode
    ? entry
    : {
        name: text("room"),
        game: text("game"),
        ...(text("map") && { map: text("map") }),
        capacity: Number(text("capacity")),
        visibility: text("visibility"),
        ...entry,
      };
  return submitRoomEntry(body, inviteCode, undefined, undefined, requestId);
}

// 숫자 초대와 홈·링크 입장 화면 사이를 이동해도 한 번에 한 요청만 전송한다.
let entering = false;
export async function submitRoomEntry(
  body: { nickname: string; name?: string },
  inviteCode?: string,
  signal?: AbortSignal,
  voice?: VoiceTarget,
  requestId?: string,
) {
  if (inviteCode !== undefined && !invitePath.test("/i/" + inviteCode))
    throw new ApiError("INVITE_NOT_FOUND", 0);
  if (
    invalidName(body.nickname, nicknameLimit) ||
    (!voice && !inviteCode && invalidName(body.name ?? "", roomNameLimit))
  )
    throw new ApiError("INVALID_REQUEST", 0);
  if (entering) throw new ApiError("ENTRY_PENDING", 0);
  requireRoomConnection();
  entering = true;
  try {
    if (!voice && !inviteCode) await prepareGuestSession();
    const pending = await beginEntry(
      body,
      voice ? "voice/" + voice.channelId : inviteCode,
      requestId,
    ).catch(() => {
      throw new ApiError("REQUEST_ID_UNAVAILABLE", 0);
    });
    try {
      requireRoomConnection();
      if (signal?.aborted) throw new ApiError("ENTRY_CANCELLED", 0);
      const payload = { ...body, request_id: pending.id };
      const result = voice
        ? await api("R057", session.transform(toSession), {
            params: { channel_id: voice.channelId },
            body: payload,
            signal,
          })
        : inviteCode
          ? await api("R026", session.transform(toSession), {
              params: { code: inviteCode },
              signal,
              body: payload,
            })
          : await api(
              "R022",
              session.extend({ invite_url: link }).transform(toSession),
              {
                body: payload,
              },
            );
      pending.complete();
      return result;
    } catch (error) {
      if (!entryOutcomeUnknown(error)) pending.rejected();
      throw error;
    }
  } finally {
    entering = false;
  }
}
export async function roomDetails(session: RoomSession, signal: AbortSignal) {
  const data = await defaultRoomApi.fetchRoomDetail(
    session.roomId,
    session.roomToken,
    signal,
  );
  if (data.myParticipantId !== session.participantId)
    throw new ApiError("INVALID_RESPONSE", 0);
  return data;
}
export function leaveRoom(session: RoomSession) {
  requireRoomConnection();
  return roomRequest("R028", z.undefined(), {
    params: { room_id: session.roomId },
    headers: { Authorization: "Bearer " + session.roomToken },
  });
}
export function removeParticipant(session: RoomSession, participantId: string) {
  requireRoomConnection();
  return roomRequest("R033", z.undefined(), {
    params: { room_id: session.roomId, participant_id: participantId },
    headers: { Authorization: "Bearer " + session.roomToken },
  });
}
export function issueCode(session: RoomSession) {
  return roomRequest(
    "R032",
    z.object({ room_code: code }).transform((data) => data.room_code),
    {
      params: { room_id: session.roomId },
      headers: { Authorization: "Bearer " + session.roomToken },
    },
  );
}

const count = z.int().nonnegative();
const milliseconds = z.int().nullable();
const metrics = z
  .object({
    directions: z.array(
      z.object({
        source_lang: language,
        target_lang: language,
        // 이전 서버는 기기에서 잰 결과를 보내지 않는다.
        playback: z
          .object({
            measured_count: count,
            first_sound_p50_ms: milliseconds,
            first_sound_p95_ms: milliseconds,
            first_sound_p95_confirmed: z.boolean(),
            completed_count: count,
            completed_p50_ms: milliseconds,
            completed_p95_ms: milliseconds,
            completed_p95_confirmed: z.boolean(),
            not_played: count,
            unreported: count,
            clock_unsynced: count,
            unmatched: count,
            speech_end_unknown: count,
            forced_end: count,
          })
          .nullish(),
      }),
    ),
  })
  .transform(({ directions }) =>
    directions.map(({ source_lang, target_lang, playback: p }) => ({
      sourceLang: source_lang,
      targetLang: target_lang,
      playback: p && {
        // 표본이 적거나 재지 못한 말이 많으면 느린 쪽의 값을 믿을 수 없다.
        firstSound: {
          count: p.measured_count,
          p50: p.first_sound_p50_ms,
          p95: p.first_sound_p95_confirmed ? p.first_sound_p95_ms : null,
        },
        completed: {
          count: p.completed_count,
          p50: p.completed_p50_ms,
          p95: p.completed_p95_confirmed ? p.completed_p95_ms : null,
        },
        missing: {
          notPlayed: p.not_played,
          unreported: p.unreported,
          clockUnsynced: p.clock_unsynced,
          unmatched: p.unmatched,
          speechEndUnknown: p.speech_end_unknown,
          forcedEnd: p.forced_end,
          endUnknown: p.measured_count - p.completed_count,
        },
      },
    })),
  );
/** 이 방에서 말이 끝나고 통역이 들리기까지 걸린 시간 */
export function roomMetrics(session: RoomSession, signal: AbortSignal) {
  return roomRequest("R038", metrics, {
    params: { room_id: session.roomId },
    headers: { Authorization: "Bearer " + session.roomToken },
    signal,
  });
}
/** 목소리 복제는 동의와 함께 다뤄야 해 이 요청으로 바꾸지 않는다. */
export type RoomSettingsChange = Partial<Omit<RoomSettings, "voiceCloneOn">>;
/** 바꾼 항목만 보내고, 서버에 저장된 설정 전체를 받는다. */
export function updateRoomSettings(
  session: RoomSession,
  change: RoomSettingsChange,
) {
  requireRoomConnection();
  return roomRequest("R034", roomSettingsSchema, {
    params: { room_id: session.roomId },
    headers: { Authorization: "Bearer " + session.roomToken },
    body: {
      speak_lang: change.speakLang,
      listen_lang: change.listenLang,
      interpretation_on: change.interpretationOn,
    },
  });
}
/** 입력창에 적은 명령이나 질문의 답을 보낸다. 명령이 실패해도 200이고 `code`로 구분한다. */
export function sendRoomCommand(
  session: RoomSession,
  body: object,
  signal?: AbortSignal,
) {
  requireRoomConnection();
  return roomRequest("R150", agentReplySchema, {
    params: { room_id: session.roomId },
    headers: { Authorization: "Bearer " + session.roomToken },
    body,
    signal,
  });
}
export type InviteTone = "friendly" | "plain";
/** 방 이름과 게임으로 만든 한 줄 초대 문구. 초대 링크는 들어 있지 않다. */
export function createInviteMessage(
  session: RoomSession,
  lang: Lang,
  tone: InviteTone,
  signal: AbortSignal,
) {
  return roomRequest(
    "R027",
    z
      .object({ lang: z.literal(lang), text: z.string().trim().min(1) })
      .transform((data) => data.text),
    {
      params: { room_id: session.roomId },
      headers: { Authorization: "Bearer " + session.roomToken },
      body: { lang, tone },
      signal,
    },
  );
}
/** 입장할 때 받은 통화 토큰은 10분 뒤 만료되므로 연결할 때마다 새로 받는다. */
export function issueLiveKitToken(session: RoomSession) {
  return roomRequest(
    "R035",
    z
      .object({ livekit_token: z.string().trim().min(1) })
      .transform((data) => data.livekit_token),
    {
      params: { room_id: session.roomId },
      headers: { Authorization: "Bearer " + session.roomToken },
    },
  );
}
export function roomEntryError(error: unknown) {
  if (
    error instanceof ApiError &&
    error.status === 403 &&
    error.code === "FORBIDDEN"
  )
    return "한 번에 한 방에만 참여할 수 있어요. 다른 탭에서 참여 중이라면 그 탭을 확인해 주세요. 참여 중인 방이 없다면 접근 권한이나 입장 정보 복구에 문제가 있을 수 있어요.";
  return roomError(error);
}

export function isReentryDenied(
  error: unknown,
): error is ApiError & { code: "ROOM_REENTRY_DENIED" } {
  return (
    error instanceof ApiError &&
    error.status === 403 &&
    error.code === "ROOM_REENTRY_DENIED"
  );
}

export function inRoomElsewhere(error: unknown) {
  return error instanceof ApiError && error.code === "IN_ROOM_ON_OTHER_DEVICE";
}

export function inviteInputError(code: unknown) {
  if (code === "INVITE_EXPIRED")
    return "만료된 초대입니다. 방장에게 새 초대 링크를 요청해 주세요.";
  if (code === "INVITE_NOT_FOUND")
    return "잘못된 초대 코드예요. 다시 입력해 주세요.";
  return "";
}

export function roomError(error: unknown) {
  const messages: Record<string, string> = {
    ENTRY_PENDING: "이전 입장 요청을 처리하고 있어요. 잠시 기다려 주세요.",
    REQUEST_ID_UNAVAILABLE:
      "요청을 준비하지 못했어요. 보안 연결을 확인하고 다시 시도해 주세요.",
    SESSION_UNAVAILABLE:
      "세션을 준비하지 못해 방을 만들지 않았어요. 다시 시도해 주세요.",
    CLIENT_OFFLINE:
      "오프라인 상태라 요청을 보내지 않았어요. 인터넷에 연결한 뒤 다시 시도해 주세요.",
    ROOM_SESSION_CHANGED:
      "참여 상태가 바뀌었거나 다른 방의 초대예요. 현재 방을 다시 확인해 주세요.",
    ROOM_SESSION_UNAVAILABLE:
      "연결 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
    IN_ROOM_ON_OTHER_DEVICE:
      "다른 기기에서 이 계정으로 방에 참여 중이에요. 그 기기에서 나온 뒤 다시 시도해 주세요.",
    LOGIN_REQUIRED:
      "로그인이 풀렸어요. 다시 로그인하거나 게스트로 입장해 주세요.",
    ACCOUNT_UNAVAILABLE:
      "로그인 상태를 확인하지 못해 입장하지 않았어요. 다시 시도해 주세요.",
    ROOM_FULL: "방이 가득 찼어요. 자리가 생기면 다시 입장해 주세요.",
    ROOM_REENTRY_DENIED:
      "방장이 회원님을 내보냈어요. 이 방이 끝날 때까지 같은 계정으로 다시 입장할 수 없어요.",
    CONSENT_REQUIRED: "이용약관과 음성 사용 및 AI 통역 처리에 동의해 주세요.",
    FORBIDDEN: "접근 권한이 없어요.",
    INVALID_REQUEST: "방 이름과 닉네임 등 입력 내용을 확인해 주세요.",
    ROOM_TOKEN_INVALID: "입장 정보가 만료됐어요. 새 초대로 다시 입장해 주세요.",
    TOO_MANY_REQUESTS: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
  };
  return (
    (error instanceof ApiError &&
      (inviteInputError(error.code) ||
        (Object.hasOwn(messages, error.code) && messages[error.code]))) ||
    "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."
  );
}

const currentRoom = z.union([
  z.object({ state: z.enum(["none", "no_session"]) }),
  z
    .object({
      state: z.enum(["ready", "reconnecting", "confirm_transfer", "pending"]),
      room_id: id,
      participant_id: id,
      session_version: z.int().nonnegative(),
      reconnect_deadline_at: z.iso.datetime().nullable(),
    })
    .transform((v) => ({
      state: v.state,
      roomId: v.room_id,
      participantId: v.participant_id,
      sessionVersion: v.session_version,
      reconnectDeadlineAt: v.reconnect_deadline_at,
    })),
]);
export type ActiveRoom = Extract<
  z.infer<typeof currentRoom>,
  { roomId: string }
>;

export function currentRoomSession(signal: AbortSignal) {
  requireRoomConnection();
  return api("R136", currentRoom, { signal });
}

export async function resumeRoom(
  previous: ActiveRoom,
  signal: AbortSignal,
  inviteCode?: string,
) {
  requireRoomConnection();
  if (entering) throw new ApiError("ENTRY_PENDING", 0);
  if (previous.state === "pending")
    throw new ApiError("ROOM_SESSION_CHANGED", 409);
  entering = true;
  try {
    const next = await api(
      "R137",
      session
        .extend({
          session_version: z.int().nonnegative(),
          resume_target: z.enum(["room", "call"]),
        })
        .transform((v) => ({
          ...toSession(v),
          sessionVersion: v.session_version,
          resumeTarget: v.resume_target,
        })),
      {
        signal,
        body: {
          expected_participant_id: previous.participantId,
          expected_session_version: previous.sessionVersion,
          confirm_transfer: previous.state === "confirm_transfer",
          ...(inviteCode ? { code: inviteCode } : {}),
        },
      },
    );
    if (
      next.roomId !== previous.roomId ||
      next.participantId !== previous.participantId ||
      next.sessionVersion <= previous.sessionVersion
    )
      throw new ApiError("INVALID_RESPONSE", 200);
    return next;
  } finally {
    entering = false;
  }
}

export function updateCallState(
  session: RoomSession,
  target: "room" | "call",
  sid: string,
  version: number,
) {
  requireRoomConnection();
  return roomRequest(
    "R138",
    z
      .object({
        target: z.literal(target),
        session_version: z.int().min(version),
      })
      .transform((v) => v.session_version),
    {
      params: { room_id: session.roomId },
      headers: { Authorization: "Bearer " + session.roomToken },
      body: { target, participant_sid: sid, expected_session_version: version },
    },
  );
}
