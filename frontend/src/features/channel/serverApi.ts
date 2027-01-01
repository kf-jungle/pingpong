import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired, useMember } from "../account/account";
import { memberPathId } from "../moderation/memberApi";
import { langSchema } from "../room/roomSchemas";

/** 서버, 카테고리, 채널 이름은 방 이름과 같은 길이까지 받는다. */
export const maxNameLength = 26;

const name = z.string().regex(/\S/);
export const server = z
  .object({ server_id: memberPathId, name, owner_user_id: memberPathId })
  .transform((v) => ({ serverId: v.server_id, name: v.name }));
const category = z
  .object({ category_id: memberPathId, name })
  .transform((v) => ({ categoryId: v.category_id, name: v.name }));
const channelType = z.enum(["text", "voice", "announcement"]);
const channel = z
  .object({
    channel_id: memberPathId,
    category_id: memberPathId.nullable(),
    name,
    type: channelType,
    participants: z.number().int().nonnegative().nullable(),
    langs: z.array(langSchema).nullable(),
  })
  .transform((v) => ({
    channelId: v.channel_id,
    categoryId: v.category_id,
    name: v.name,
    type: v.type,
  }));
const detail = z
  .object({
    server,
    can_create_channel: z.boolean(),
    categories: z.array(category),
    channels: z.array(channel),
  })
  .transform((v) => ({
    server: v.server,
    canCreateChannel: v.can_create_channel,
    categories: v.categories,
    channels: v.channels,
  }));

export type ChannelType = z.infer<typeof channelType>;
export type Channel = z.infer<typeof channel>;
export type Category = z.infer<typeof category>;
export type ServerTemplate = "empty" | "friends" | "community";

const api = createApi((path, init) =>
  sessionFetch(path, { ...init, cache: "no-store" }),
);
export const request: typeof api = (...args) =>
  api(...args).catch((error: unknown) => {
    noteLoginRequired(error);
    throw error;
  });

export function createServer(body: { name: string; template: ServerTemplate }) {
  return request("R052", server, { body });
}

export function createCategory(serverId: string, body: { name: string }) {
  return request("R055", category, { params: { server_id: serverId }, body });
}

export function createChannel(
  serverId: string,
  body: { name: string; type: ChannelType; category_id: string | null },
) {
  return request("R056", channel, { params: { server_id: serverId }, body });
}

/** 같은 탭에서 다른 계정으로 바꿔도 앞 계정의 서버가 보이지 않게 회원마다 따로 둔다. */
function useServerKey() {
  const member = useMember();
  return ["servers", member && member.userId];
}

// 로그아웃하면 서버를 보는 화면이 사라진다. 그때 받은 내용도 지운다.
const options = { networkMode: "always", retry: false, gcTime: 0 } as const;

export function useServers() {
  const key = useServerKey();
  return useQuery({
    ...options,
    queryKey: [...key, "list"],
    queryFn: ({ signal }) =>
      request("R053", z.object({ items: z.array(server) }), { signal }),
    enabled: key[1] !== null,
    select: (data) => data.items,
  });
}

export function useServer(serverId: string | null) {
  const key = useServerKey();
  const { data, isError, isPending, refetch } = useQuery({
    ...options,
    queryKey: [...key, "detail", serverId],
    queryFn: async ({ signal }) => {
      try {
        return await request("R054", detail, {
          params: { server_id: serverId ?? "" },
          signal,
        });
      } catch (error) {
        // 실패로 두면 전에 받은 채널이 남는다. 볼 권한을 잃은 것은 결과로 저장해 지운다.
        if (error instanceof ApiError && error.code === "FORBIDDEN")
          return null;
        throw error;
      }
    },
    enabled: key[1] !== null && serverId !== null,
  });
  const denied = data === null;
  return {
    data: data ?? undefined,
    denied,
    failed: isError && !denied,
    isPending,
    refetch,
  };
}

export type OpenServer = {
  serverId: string;
  guest: boolean;
  pending: boolean;
  failed: boolean;
  /** 채널이 하나도 없는 서버를 열었다. 사라진 채널의 주소와 구분한다. */
  empty: boolean;
  canCreateChannel: boolean;
  name: string | undefined;
  channel: Channel | undefined;
};

/** 주소에 서버가 적혀 있을 때만 값이 있다. 새로고침하거나 주소를 다시 열어도 같은 서버와 채널을 고른다. */
export function useOpenServer(): OpenServer | null {
  const [query] = useSearchParams();
  const serverId = query.get("server_id");
  const channelId = query.get("channel_id");
  const member = useMember();
  const server = useServer(serverId);
  if (serverId === null) return null;
  const channels = server.data?.channels;
  return {
    serverId,
    guest: !member,
    pending: server.isPending,
    failed: server.failed,
    empty: channelId === null && channels?.length === 0,
    canCreateChannel: !!server.data?.canCreateChannel,
    name: server.data?.server.name,
    // 서버만 고르면 첫 글 채널을 연다.
    channel:
      channelId === null
        ? (channels?.find((c) => c.type === "text") ?? channels?.[0])
        : channels?.find((c) => c.channelId === channelId),
  };
}

const screens = {
  text: "channel-text",
  voice: "channel-voice",
  announcement: "channel-notice",
} satisfies Record<ChannelType, string>;

const pathOf = (type: ChannelType, query: Record<string, string>) =>
  "/screens/" + screens[type] + "?" + new URLSearchParams(query);

export const serverPath = (serverId: string) =>
  pathOf("text", { server_id: serverId });

export const channelPath = (serverId: string, { channelId, type }: Channel) =>
  pathOf(type, { server_id: serverId, channel_id: channelId });

export function serverError(error: unknown) {
  switch (error instanceof ApiError ? error.code : undefined) {
    case "LOGIN_REQUIRED":
      return "로그인이 만료됐어요. 다시 로그인해 주세요.";
    case "FORBIDDEN":
      return "이 서버에서 할 수 없는 작업이에요.";
    case "NOT_FOUND":
      return "카테고리를 찾을 수 없어요. 새로고침한 뒤 다시 시도해 주세요.";
    case "INVALID_REQUEST":
      return "이름을 확인해 주세요.";
    default:
      return "서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.";
  }
}
