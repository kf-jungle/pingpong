import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { apiOrigin, sessionFetch } from "../../shared/api/session";
import { langSchema, type Lang } from "../room/roomSchemas";
import { accountNotice, emailAccountNotice } from "./accountNotice";

const memberSchema = z
  .object({
    user_id: z.string().min(1),
    nickname: z.string().min(1),
    tag: z.string().min(1),
    email: z.string().nullable(),
    has_password: z.boolean(),
    speak_lang: langSchema.nullable(),
    listen_lang: langSchema.nullable(),
    ai_processing: z.boolean().nullable(),
    status: z.string().optional(),
    bio: z.string().nullable().optional(),
    status_message: z.string().nullable().optional(),
  })
  .transform((v) => ({
    userId: v.user_id,
    nickname: v.nickname,
    tag: v.tag,
    email: v.email,
    hasPassword: v.has_password,
    speakLang: v.speak_lang,
    listenLang: v.listen_lang,
    aiProcessing: v.ai_processing,
    // 이전 서버의 응답에는 활동 상태와 소개가 없다.
    ...(v.status !== undefined && { status: v.status }),
    ...(v.bio !== undefined && { bio: v.bio }),
    ...(v.status_message !== undefined && { statusMessage: v.status_message }),
  }));
export type Member = z.infer<typeof memberSchema>;

const api = createApi(sessionFetch);

export function fetchMe() {
  return api("R008", memberSchema);
}

export type MemberChange = {
  nickname?: string;
  speakLang?: Lang;
  listenLang?: Lang;
  aiProcessing?: boolean;
  expectedUserId?: string;
  status?: string;
  /** 소개와 상태 메시지는 빈 문자열을 보내면 지워진다. */
  bio?: string;
  statusMessage?: string;
};

export function patchMe(change: MemberChange) {
  // 값이 없는 필드는 JSON으로 바꿀 때 빠져 서버의 기존 값이 유지된다.
  return api("R009", memberSchema, {
    body: {
      nickname: change.nickname,
      speak_lang: change.speakLang,
      listen_lang: change.listenLang,
      ai_processing: change.aiProcessing,
      expected_user_id: change.expectedUserId,
      notice_version: change.aiProcessing ? accountNotice.version : undefined,
      status: change.status,
      bio: change.bio,
      status_message: change.statusMessage,
    },
  });
}

export function postLogout() {
  return api("R007", z.undefined());
}

export function postLogin(email: string, password: string) {
  return api("R005", memberSchema, { body: { email, password } });
}

export function putPassword(newPassword: string, currentPassword?: string) {
  return api("R010", z.undefined(), {
    body: { current_password: currentPassword, new_password: newPassword },
  });
}

export function postPasswordReset(form: {
  email: string;
  code: string;
  password: string;
}) {
  return api("R006", z.undefined(), {
    body: { email: form.email, code: form.code, new_password: form.password },
  });
}

/** 가입한 이메일인지와 관계없이 서버의 응답이 같다. */
export function postEmailCode(
  email: string,
  purpose: "signup" | "password_reset",
) {
  return api(
    "R003",
    z
      .object({ expires_at: z.iso.datetime() })
      .transform((v) => new Date(v.expires_at)),
    { body: { email, purpose } },
  );
}

/** 브라우저가 직접 이동할 주소. 초대 코드가 서버 로그에 남지 않도록 아무 값도 붙이지 않는다. */
export function googleLoginUrl() {
  return apiOrigin() + "/api/v1/auth/google";
}

// API 연동표에 ID가 없는 경로는 공통 클라이언트 대신 직접 요청한다.
async function authRequest<T>(
  path: "google/signup" | "email/verify",
  schema: z.ZodType<T>,
  body?: object,
) {
  const response = await sessionFetch("/api/v1/auth/" + path, {
    method: body ? "POST" : "GET",
    signal: AbortSignal.timeout(10000),
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = z.object({ code: z.string() }).safeParse(data);
    throw new ApiError(
      error.success ? error.data.code : "REQUEST_FAILED",
      response.status,
    );
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new ApiError("INVALID_RESPONSE", response.status);
  return result.data;
}

/** 맞으면 이 브라우저의 세션에 가입 대기가 생긴다. */
export function verifyEmailCode(email: string, code: string) {
  // 본문이 없는 204는 위에서 null이 된다.
  return authRequest("email/verify", z.null(), { email, code });
}

/** Google이든 이메일이든 본인 확인을 마치고 가입을 기다리는 계정. */
export function fetchSignup() {
  return authRequest(
    "google/signup",
    z
      .object({
        signup_id: z.string().min(1),
        email: z.string().min(1),
        // 서버만 이전 버전으로 되돌리면 이 값이 없고, 그때는 Google 가입만 된다.
        password_required: z.boolean().default(false),
      })
      .transform((v) => ({
        signupId: v.signup_id,
        email: v.email,
        passwordRequired: v.password_required,
      })),
  );
}

export function postSignup(form: {
  autoVoice?: boolean;
  signupId: string;
  passwordRequired: boolean;
  password: string;
  nickname: string;
  speakLang: Lang;
  listenLang: Lang;
}) {
  const body = {
    signup_id: form.signupId,
    nickname: form.nickname,
    speak_lang: form.speakLang,
    listen_lang: form.listenLang,
    // 두 필수 항목에 동의해야만 이 요청을 보낼 수 있다.
    terms_accepted: true,
    ai_processing: true,
    ...(form.autoVoice && { auto_voice: true }),
  };
  return form.passwordRequired
    ? api("R004", memberSchema, {
        body: {
          ...body,
          password: form.password,
          notice_version: emailAccountNotice.version,
        },
      })
    : authRequest("google/signup", memberSchema, {
        ...body,
        notice_version: accountNotice.version,
      });
}
