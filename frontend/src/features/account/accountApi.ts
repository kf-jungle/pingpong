import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { apiOrigin, sessionFetch } from "../../shared/api/session";
import { langSchema, type Lang } from "../room/roomSchemas";
import { accountNotice } from "./accountNotice";

const memberSchema = z
  .object({
    user_id: z.string().min(1),
    nickname: z.string().min(1),
    tag: z.string().min(1),
    email: z.string().nullable(),
    speak_lang: langSchema.nullable(),
    listen_lang: langSchema.nullable(),
    ai_processing: z.boolean().nullable(),
  })
  .transform((v) => ({
    userId: v.user_id,
    nickname: v.nickname,
    tag: v.tag,
    email: v.email,
    speakLang: v.speak_lang,
    listenLang: v.listen_lang,
    aiProcessing: v.ai_processing,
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
};

export function patchMe(change: MemberChange) {
  // 값이 없는 필드는 JSON으로 바꿀 때 빠져 서버의 기존 값이 유지된다.
  return api("R009", memberSchema, {
    body: {
      nickname: change.nickname,
      speak_lang: change.speakLang,
      listen_lang: change.listenLang,
      ai_processing: change.aiProcessing,
    },
  });
}

export function postLogout() {
  return api("R007", z.undefined());
}

/** 브라우저가 직접 이동할 주소. 초대 코드가 서버 로그에 남지 않도록 아무 값도 붙이지 않는다. */
export function googleLoginUrl() {
  return apiOrigin() + "/api/v1/auth/google";
}

// 가입 경로는 API 연동표에 ID가 없어 공통 클라이언트 대신 직접 요청한다.
async function signupRequest<T>(schema: z.ZodType<T>, body?: object) {
  const response = await sessionFetch("/api/v1/auth/google/signup", {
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

export function fetchSignup() {
  return signupRequest(
    z
      .object({ signup_id: z.string().min(1), email: z.string().min(1) })
      .transform((v) => ({ signupId: v.signup_id, email: v.email })),
  );
}

export function postSignup(form: {
  signupId: string;
  nickname: string;
  speakLang: Lang;
  listenLang: Lang;
}) {
  return signupRequest(memberSchema, {
    signup_id: form.signupId,
    nickname: form.nickname,
    speak_lang: form.speakLang,
    listen_lang: form.listenLang,
    // 두 필수 항목에 동의해야만 이 요청을 보낼 수 있다.
    terms_accepted: true,
    ai_processing: true,
    notice_version: accountNotice.version,
  });
}
