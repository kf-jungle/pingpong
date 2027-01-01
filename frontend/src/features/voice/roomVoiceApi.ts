import { z } from "zod";
import type { RoomSession } from "../room/roomApi";
import { ApiError } from "../../shared/api/client";
import { ticket, voiceFetch } from "./voiceApi";
import { readOrChangeVoice } from "./roomVoiceSession";

function roomVoicePath(session: RoomSession) {
  return (
    "/api/v1/rooms/" +
    encodeURIComponent(session.roomId) +
    "/participants/me/voice-sample"
  );
}

export const status = z
  .object({
    voice_sample_id: z.string().nullable(),
    voice_clone_on: z.boolean(),
    automatic: z.boolean().optional(),
    auto_voice_pending: z.boolean().optional(),
    voice_sample_consent: z.boolean(),
    ai_processing_consent: z.boolean(),
    transcript_consent: z.boolean(),
    state: z.enum(["none", "ready", "collecting", "failed"]),
  })
  .transform((s) => ({
    id: s.voice_sample_id,
    automatic: s.automatic === true,
    pending: s.auto_voice_pending === true,
    enabled: s.voice_clone_on,
    state: s.state,
    voiceConsent: s.voice_sample_consent,
    aiConsent: s.ai_processing_consent,
    transcript: s.transcript_consent,
  }));

type VoiceChange = {
  id: string | null;
  enabled: boolean;
  grant: boolean;
  fromEntry?: boolean;
};

export async function requestVoice(
  session: RoomSession,
  change?: VoiceChange,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(10000);
  const response = await voiceFetch(
    roomVoicePath(session) + (change?.fromEntry ? "?from_entry=true" : ""),
    {
      method: change ? "PUT" : "GET",
      headers: {
        Authorization: "Bearer " + session.roomToken,
        "Content-Type": "application/json",
      },
      body: change
        ? JSON.stringify({
            voice_sample_id: change.id,
            voice_clone_on: change.enabled,
            grant_voice_consent: change.grant,
          })
        : undefined,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    },
  );
  if (!response.ok) throw new ApiError("VOICE_SELECTION", response.status);
  const result = status.parse(await response.json());
  signal?.throwIfAborted();
  return result;
}

export function selection(
  session: RoomSession,
  signal: AbortSignal,
  change?: VoiceChange,
) {
  // 화면이 닫혀도 이미 요청한 저장은 세션의 동의 큐에서 끝까지 처리한다.
  if (change)
    return readOrChangeVoice(
      session,
      () => requestVoice(session, change),
      () => requestVoice(session),
    );
  return readOrChangeVoice(session, () => {
    signal.throwIfAborted();
    return requestVoice(session, undefined, signal);
  });
}

export async function beginAutomatic(
  session: RoomSession,
  owner?: string | null,
  fromEntry = false,
) {
  const response = await voiceFetch(
    roomVoicePath(session) +
      "/automatic" +
      (fromEntry ? "?from_entry=true" : ""),
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session.roomToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        grant_voice_consent: true,
        ...(owner && { save_to_account_id: owner }),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new ApiError("VOICE_SELECTION", response.status);
  return ticket.parse(await response.json());
}

export async function endAutomatic(
  session: RoomSession,
  id: string,
  action: "complete" | "cancel",
  signal?: AbortSignal,
) {
  if (!/^vs_[\w-]+$/.test(id)) throw new ApiError("VOICE_SAMPLE_INVALID", 0);
  const complete = action === "complete";
  const deadline = AbortSignal.timeout(complete ? 30000 : 10000);
  const response = await voiceFetch(
    roomVoicePath(session) + "/automatic/" + id + (complete ? "/complete" : ""),
    {
      method: complete ? "POST" : "DELETE",
      headers: { Authorization: "Bearer " + session.roomToken },
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    },
  );
  if (!response.ok) throw new ApiError("VOICE_SELECTION", response.status);
  return status.parse(await response.json());
}
