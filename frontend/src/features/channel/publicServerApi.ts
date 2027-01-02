import { z } from "zod";
import { ApiError } from "../../shared/api/client";
import { memberPathId } from "../moderation/memberApi";
import { langSchema } from "../room/roomSchemas";
import { request, server, serverError } from "./serverApi";

const publicServer = z
  .object({
    server_id: memberPathId,
    name: z.string().regex(/\S/),
    game: z.string().nullable(),
    official: z.boolean(),
    member_count: z.number().int().nonnegative(),
    langs: z.array(langSchema),
  })
  .transform((v) => ({
    serverId: v.server_id,
    name: v.name,
    game: v.game,
    official: v.official,
    memberCount: v.member_count,
    langs: v.langs,
  }));

export type PublicServer = z.infer<typeof publicServer>;
export type ServerFilters = { name: string; game: string; official: boolean };

/** 서버가 한 번에 주는 최대 개수 */
export const maxPublicServers = 50;

export async function discoverServers(
  { name, game, official }: ServerFilters,
  signal: AbortSignal,
) {
  const { items } = await request(
    "R071",
    z.object({ items: z.array(publicServer) }),
    {
      query: {
        ...(name && { q: name }),
        ...(game && { game }),
        ...(official && { official: "true" }),
      },
      signal,
    },
  );
  return items;
}

/** 다른 탭에서 계정이 바뀌었으면 서버가 거절하도록 확인 창을 본 회원을 함께 보낸다. */
export function joinPublicServer(serverId: string, userId: string) {
  return request("R070", server, {
    params: { server_id: serverId },
    body: { expected_user_id: userId },
  });
}

export function publicJoinError(error: unknown) {
  const code = error instanceof ApiError ? error.code : undefined;
  if (code === "NOT_FOUND")
    return "이제 공개하지 않는 서버예요. 다른 서버를 찾아보세요.";
  if (code === "SERVER_BANNED") return "이 서버에서 차단되어 가입할 수 없어요.";
  if (code === "FORBIDDEN")
    return "로그인한 계정이 바뀌었어요. 새로고침한 뒤 다시 골라 주세요.";
  return serverError(error);
}
