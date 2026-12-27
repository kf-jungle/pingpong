import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { apiUrl, sessionFetch } from "../../shared/api/session";
import { prepareEntry } from "../onboarding/consent";
import { entryNoticeBody } from "../onboarding/roomEntryNotice";
import { beginEntry } from "./entryWarning";

export const games = {
  pubg: "배틀그라운드",
  valorant: "발로란트",
  overwatch2: "오버워치 2",
  lol: "리그 오브 레전드",
  lostark: "로스트아크",
  minecraft: "마인크래프트",
};
export function gameName(key: string) {
  return Object.hasOwn(games, key) ? games[key as keyof typeof games] : key;
}
export const languages = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  zh: "中文",
};
const language = z.enum(["ko", "en", "ja", "zh"]);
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
export const invitePath = /^\/i\/([A-Za-z0-9_-]+)$/;
const link = z
  .url({ protocol: /^https?$/ })
  .transform((url) => new URL(url).pathname)
  .refine((path) => invitePath.test(path));
const code = z.string().regex(/^\d{6}$/);
const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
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
const detail = z
  .object({
    room: room.extend({
      visibility: z.enum(["private", "public"]),
      host_participant_id: id,
    }),
    my_participant_id: id,
    invite: z
      .object({ invite_url: link, room_code: code.nullable() })
      .nullish(),
    participants: z.array(
      z.object({
        participant_id: id,
        nickname: z.string().min(1),
        speak_lang: language,
      }),
    ),
    my_settings: z.object({ speak_lang: language, listen_lang: language }),
  })
  .transform(
    ({ room, my_participant_id, invite, participants, my_settings }) => ({
      name: room.name,
      game: room.game,
      map: room.map,
      capacity: room.capacity,
      visibility: room.visibility,
      hostId: room.host_participant_id,
      myId: my_participant_id,
      speakLang: my_settings.speak_lang,
      listenLang: my_settings.listen_lang,
      invite:
        invite && room.host_participant_id === my_participant_id
          ? { path: invite.invite_url, code: invite.room_code }
          : null,
      participants: participants.map((p) => ({
        id: p.participant_id,
        nickname: p.nickname,
        speakLang: p.speak_lang,
      })),
    }),
  );
const api = createApi(sessionFetch);
// 연결이 돌아와도 창을 닫은 사용자의 요청이 뒤늦게 실행되지 않도록 한다.
export function requireRoomConnection() {
  if (navigator.onLine === false) throw new ApiError("CLIENT_OFFLINE", 0);
}
function authorized(session: RoomSession) {
  return createApi((path, init) =>
    fetch(apiUrl(path), {
      ...init,
      // 방 토큰으로 인증하므로 병렬 요청이 로그인 세션을 함께 갱신하지 않도록 한다.
      credentials: "omit",
      headers: {
        ...init.headers,
        Authorization: "Bearer " + session.roomToken,
      },
    }),
  );
}
export function previewInvite(code: string, signal?: AbortSignal) {
  if (!invitePath.test("/i/" + code))
    throw new ApiError("INVITE_NOT_FOUND", 404);
  return api("R025", invitePreview, { params: { code }, signal });
}
// 응답만 유실돼도 서버에서 방 생성이나 입장이 이미 확정됐을 수 있다.
export function entryOutcomeUnknown(error: unknown) {
  if (!(error instanceof ApiError)) return true;
  // 상태 0은 방 생성·입장 요청을 보내기 전에 발생한 오류다.
  const { status } = error;
  return (
    status !== 0 &&
    (status < 400 || status === 408 || status === 429 || status >= 500)
  );
}

async function prepareGuestSession() {
  if (!import.meta.env.DEV || import.meta.env.VITE_PP14_MOCK_SESSION !== "true")
    return;
  try {
    const response = await sessionFetch("/api/v1/dev/guest-session", {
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

export async function enterRoom(form: FormData, inviteCode?: string) {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const profile = roomProfile(form);
  if (!inviteCode && !text("room")) throw new ApiError("INVALID_REQUEST", 0);
  const entry = {
    nickname: profile.nickname,
    speak_lang: profile.speakLang,
    listen_lang: profile.listenLang,
    ...entryNoticeBody(profile),
    consents: {
      ai_processing: profile.consent.aiProcessing,
      voice_sample: profile.consent.voiceEnrollment,
      transcript: profile.consent.transcript,
    },
  };
  const body = inviteCode
    ? entry
    : {
        name: text("room"),
        game: text("game"),
        capacity: Number(text("capacity")),
        visibility: text("visibility"),
        ...entry,
      };
  return submitRoomEntry(body, inviteCode);
}

// 숫자 초대와 홈·링크 입장 화면 사이를 이동해도 한 번에 한 요청만 전송한다.
let entering = false;
export async function submitRoomEntry(
  body: object,
  inviteCode?: string,
  signal?: AbortSignal,
) {
  if (inviteCode !== undefined && !invitePath.test("/i/" + inviteCode))
    throw new ApiError("INVITE_NOT_FOUND", 0);
  if (entering) throw new ApiError("ENTRY_PENDING", 0);
  requireRoomConnection();
  entering = true;
  try {
    if (!inviteCode) await prepareGuestSession();
    const pending = await beginEntry(body, inviteCode).catch(() => {
      throw new ApiError("REQUEST_ID_UNAVAILABLE", 0);
    });
    try {
      requireRoomConnection();
      if (signal?.aborted) throw new ApiError("ENTRY_CANCELLED", 0);
      const payload = { ...body, request_id: pending.id };
      const result = inviteCode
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
  const data = await authorized(session)("R024", detail, {
    params: { room_id: session.roomId },
    signal,
  });
  if (data.myId !== session.participantId)
    throw new ApiError("INVALID_RESPONSE", 0);
  return data;
}
export function issueCode(session: RoomSession) {
  return authorized(session)(
    "R032",
    z.object({ room_code: code }).transform((data) => data.room_code),
    { params: { room_id: session.roomId } },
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

export function roomError(error: unknown) {
  const messages: Record<string, string> = {
    ENTRY_PENDING: "이전 입장 요청을 처리하고 있어요. 잠시 기다려 주세요.",
    REQUEST_ID_UNAVAILABLE:
      "요청을 준비하지 못했어요. 보안 연결을 확인하고 다시 시도해 주세요.",
    SESSION_UNAVAILABLE:
      "세션을 준비하지 못해 방을 만들지 않았어요. 다시 시도해 주세요.",
    CLIENT_OFFLINE:
      "오프라인 상태라 요청을 보내지 않았어요. 인터넷에 연결한 뒤 다시 시도해 주세요.",
    ROOM_FULL: "방이 가득 찼어요. 자리가 생기면 다시 입장해 주세요.",
    INVITE_EXPIRED: "만료된 초대입니다. 방장에게 새 초대 링크를 요청해 주세요.",
    INVITE_NOT_FOUND: "초대 코드나 링크를 다시 확인해 주세요.",
    CONSENT_REQUIRED:
      "게스트 이용약관과 음성 사용 및 AI 통역 처리에 동의해 주세요.",
    FORBIDDEN: "접근 권한이 없어요.",
    INVALID_REQUEST: "방 이름과 닉네임 등 입력 내용을 확인해 주세요.",
    ROOM_TOKEN_INVALID: "입장 정보가 만료됐어요. 새 초대로 다시 입장해 주세요.",
    TOO_MANY_REQUESTS: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
  };
  return (
    (error instanceof ApiError &&
      Object.hasOwn(messages, error.code) &&
      messages[error.code]) ||
    "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."
  );
}
