import { sessionFetch } from "../../shared/api/session";
import { z } from "zod";
import { createApi, ApiError } from "../../shared/api/client";
import { missingConsent, type Consent, type RoomEntry } from "./consent";

const response = z.object({
  ai_processing: z.boolean(),
  voice_sample: z.boolean(),
  transcript: z.boolean(),
});

// 일반 음성 사용과 개인 목소리 샘플 등록은 별도 선택이다.
function consentBody(consent: Consent) {
  return {
    ai_processing: consent.aiProcessing,
    voice_sample: consent.voiceEnrollment,
    transcript: consent.transcript,
  };
}

// PP-14의 R026 호출 경계에서 사용한다. 목소리 샘플은 등록이 완료된 경우에만 지정한다.
export function joinBody(entry: RoomEntry, voiceSampleId?: string) {
  if (!entry.termsAccepted || missingConsent(entry.consent).length)
    throw new ApiError("CONSENT_REQUIRED", 422);
  return {
    nickname: entry.nickname,
    speak_lang: entry.speakLang,
    listen_lang: entry.listenLang,
    consents: consentBody(entry.consent),
    ...(entry.consent.voiceEnrollment && voiceSampleId
      ? { voice_sample_id: voiceSampleId }
      : {}),
  };
}

const joined = z.object({
  room_id: z.string().trim().min(1),
  participant_id: z.string().trim().min(1),
  room_token: z.string().trim().min(1),
  livekit_token: z.string().trim().min(1),
});
export async function joinByInvite(
  code: string,
  entry: RoomEntry,
  signal: AbortSignal,
) {
  const data = await createApi(sessionFetch)("R026", joined, {
    params: { code },
    body: joinBody(entry),
    signal,
  });
  return {
    roomId: data.room_id,
    participantId: data.participant_id,
    roomToken: data.room_token,
    livekitToken: data.livekit_token,
  };
}
type RoomSession = Pick<
  NonNullable<RoomEntry["session"]>,
  "roomId" | "roomToken"
>;

export async function updateConsents(
  session: RoomSession,
  consent: Consent,
): Promise<Consent> {
  const api = createApi((path, init) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", "Bearer " + session.roomToken);
    return sessionFetch(path, { ...init, headers });
  });
  const result = await api("R029", response, {
    params: { room_id: session.roomId },
    body: consentBody(consent),
  });
  if (
    result.voice_sample !== consent.voiceEnrollment ||
    result.ai_processing !== consent.aiProcessing ||
    result.transcript !== consent.transcript
  )
    throw new ApiError("INVALID_RESPONSE", 200);
  return { ...consent, transcript: result.transcript };
}
