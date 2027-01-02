import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { reportReasons } from "./reportApi";

const request = createApi(async (path, init) => {
  const response = await sessionFetch(path, { ...init, cache: "no-store" });
  if (response.ok && response.status !== 200)
    throw new ApiError("INVALID_RESPONSE", response.status);
  return response;
});

const id = z.string().regex(/^\S+$/);
const report = z
  .strictObject({
    report_id: id,
    target_type: z.enum(["USER", "MESSAGE"]),
    created_at: z.iso.datetime(),
    reason_codes: z
      .array(z.enum([...reportReasons.USER, ...reportReasons.MESSAGE]))
      .min(1),
  })
  .refine(
    ({ reason_codes, target_type }) =>
      new Set(reason_codes).size === reason_codes.length &&
      reason_codes.every((code) => reportReasons[target_type].includes(code)),
  )
  .transform(({ report_id, target_type, created_at, reason_codes }) => ({
    reportId: report_id,
    targetType: target_type,
    createdAt: created_at,
    reasonCodes: reason_codes,
  }));

export function listReports(
  serverId: string,
  before: string | undefined,
  signal: AbortSignal,
) {
  const page = z
    .strictObject({
      server_id: z.literal(serverId),
      items: z.array(report).max(30),
      next_before: id.nullable(),
    })
    .refine(
      ({ items, next_before }) =>
        new Set(items.map((item) => item.reportId)).size === items.length &&
        !items.some((item) => item.reportId === before) &&
        (next_before === null || next_before === items.at(-1)?.reportId),
    )
    .transform(({ items, next_before }) => ({
      items,
      nextBefore: next_before,
    }));
  return request("R117", page, {
    params: { server_id: serverId },
    query: before ? { before } : undefined,
    signal,
  });
}
