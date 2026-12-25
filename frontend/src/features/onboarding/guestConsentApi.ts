import { z } from "zod";
import notice from "../../../../contracts/examples/guest-consent-v2.json";
import { ApiError } from "../../shared/api/client";

const endpoint = "/api/v1/local/guest-consents";
const receipt = z.object({
  entry_id: z.uuid(),
  notice_version: z.literal(notice.version),
  transcript: z.boolean(),
});

async function save(
  path: string,
  entryId: string,
  body: object,
  transcript: boolean,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(10000);
  const result = await fetch(endpoint + path, {
    method: path ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    body: JSON.stringify({ ...body, notice_version: notice.version }),
  });
  if (!result.ok) {
    const error = z
      .object({ code: z.string() })
      .safeParse(await result.json().catch(() => null));
    throw new ApiError(
      error.success ? error.data.code : "REQUEST_FAILED",
      result.status,
    );
  }
  const data = receipt.safeParse(await result.json());
  if (
    !data.success ||
    data.data.entry_id !== entryId ||
    data.data.transcript !== transcript
  )
    throw new ApiError("INVALID_RESPONSE", result.status);
  return data.data.entry_id;
}

export type GuestChoice = {
  mode: "SPEAK" | "LISTEN" | "SERVER";
  roomId: number | null;
  termsChecked: boolean;
  aiChecked: boolean;
  voiceChecked: boolean;
};
export function saveGuestEntry(
  eventId: string,
  choice: GuestChoice,
  signal: AbortSignal,
) {
  return save(
    "",
    eventId,
    {
      event_id: eventId,
      room_id: choice.roomId,
      mode: choice.mode,
      terms_accepted: true,
      ai_processing: choice.mode === "SPEAK",
      voice_use: choice.mode === "SPEAK",
      terms_checked: choice.termsChecked,
      ai_checked: choice.aiChecked,
      voice_checked: choice.voiceChecked,
    },
    false,
    signal,
  );
}

export function saveGuestTranscript(entryId: string, transcript: boolean) {
  return save(
    "/" + encodeURIComponent(entryId) + "/transcript",
    entryId,
    { transcript },
    transcript,
  );
}
