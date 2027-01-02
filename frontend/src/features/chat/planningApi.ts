import { z } from "zod";
import { createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired } from "../account/account";
import { memberPathId as id } from "../moderation/memberApi";
import { sequence } from "./messageApi";

const api = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
function failed(error: unknown): never {
  noteLoginRequired(error);
  throw error;
}
const instant = z.iso.datetime({ offset: true });
const reservation = z
  .object({
    scheduled_id: z.uuid(),
    destination: z.string().nullish(),
    channel_id: id,
    text: z.string(),
    file_ids: z.array(id),
    send_at: instant,
    revision: z.number().int().positive(),
    state: z.enum(["pending", "failed"]),
  })
  .transform((v) => ({
    id: v.scheduled_id,
    destination: v.destination,
    channel: v.channel_id,
    text: v.text,
    files: v.file_ids,
    at: v.send_at,
    revision: v.revision,
    state: v.state,
  }));
export type Reservation = z.infer<typeof reservation>;
export function reservations(signal: AbortSignal) {
  return api("R093", z.object({ items: z.array(reservation) }), {
    signal,
  }).catch(failed);
}
export function saveSchedule(
  channel: string,
  text: string,
  at: string,
  files: string[],
  requestId: string,
  prior?: Reservation,
) {
  const body = {
    text,
    send_at: at,
    file_ids: files,
    request_id: requestId,
    revision: prior?.revision,
  };
  return api(
    prior ? "R150" : "R092",
    reservation.refine(
      (r) => r.channel === channel && (!prior || r.id === prior.id),
    ),
    {
      params: prior
        ? { scheduled_id: prior.id }
        : { channel_id: id.parse(channel) },
      body,
    },
  ).catch(failed);
}
export function cancelSchedule(item: Reservation) {
  return api("R094", z.undefined(), {
    params: { scheduled_id: item.id },
  }).catch(failed);
}

const results = z
  .object({
    channels: z.array(
      z
        .object({
          channel_id: id,
          name: z.string(),
          type: z.enum(["text", "announcement", "direct", "group"]),
        })
        .transform((c) => ({ id: c.channel_id, name: c.name, type: c.type })),
    ),
    items: z.array(
      z
        .object({
          message_id: id,
          channel_id: id,
          channel_seq: sequence,
          author_id: id,
          nickname: z.string(),
          text: z.string(),
          translation: z.string().nullish(),
          created_at: instant,
        })
        .transform((m) => ({
          id: m.message_id,
          channel: m.channel_id,
          seq: m.channel_seq,
          author: m.author_id,
          name: m.nickname,
          text: m.text,
          translation: m.translation,
          at: m.created_at,
        })),
    ),
    more: z.boolean(),
  })
  .refine((p) =>
    p.items.every((m) => p.channels.some((c) => c.id === m.channel)),
  );
export type Hit = z.infer<typeof results>["items"][number];
export function search(query: Record<string, string>, signal: AbortSignal) {
  return api("R091", results, { query, signal }).catch(failed);
}

const secureUrl = z.url().refine((s) => new URL(s).protocol === "https:");
const fileDetail = z.object({
  file_id: id,
  status: z.enum(["ready", "pending", "rejected"]),
  download_url: secureUrl.nullish(),
});
export async function loadFile(fileId: string, signal?: AbortSignal) {
  return api(
    "R090",
    fileDetail.refine((f) => f.file_id === fileId),
    { params: { file_id: id.parse(fileId) }, signal },
  ).catch(failed);
}
export async function uploadFile(file: File, signal: AbortSignal) {
  const type = file.type || "application/octet-stream";
  const target = await api(
    "R089",
    z.object({ file_id: id, upload_url: secureUrl }),
    {
      body: { file_name: file.name, content_type: type, size_bytes: file.size },
      signal,
    },
  ).catch(failed);
  const saved = await fetch(target.upload_url, {
    method: "PUT",
    credentials: "omit",
    headers: { "Content-Type": type },
    body: file,
    signal,
    redirect: "error",
  });
  if (!saved.ok) throw new Error("UPLOAD_FAILED");
  for (let i = 0; i < 15; i++) {
    const detail = await loadFile(target.file_id, signal);
    if (detail.status === "ready") return target.file_id;
    if (detail.status === "rejected") break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("NOT_READY");
}
