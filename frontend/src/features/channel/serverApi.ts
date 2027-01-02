import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { noteLoginRequired, useMember } from "../account/account";
import { memberPathId } from "../moderation/memberApi";
import { useRoomSession } from "../room/roomSession";
import { useSession } from "../room/session";
import { langSchema } from "../room/roomSchemas";

/** 서버, 카테고리, 채널 이름은 방 이름과 같은 길이까지 받는다. */
export const maxNameLength = 26;

const name = z.string().regex(/\S/);
export const server = z
  .object({
    server_id: memberPathId,
    name,
    owner_user_id: memberPathId,
    // 배포하는 동안 이전 서버는 두 값을 보내지 않는다. 그 서버에는 공개 서버가 없다.
    game: name.nullable().default(null),
    visibility: z.enum(["public", "private"]).default("private"),
    // 이전 서버는 이 값을 보내지 않고 일반 멤버의 초대를 막는다.
    members_can_invite: z.boolean().default(false),
  })
  .transform((v) => ({
    serverId: v.server_id,
    name: v.name,
    ownerUserId: v.owner_user_id,
    game: v.game,
    visibility: v.visibility,
    membersCanInvite: v.members_can_invite,
  }));
const category = z
  .object({ category_id: memberPathId, name })
  .transform((v) => ({ categoryId: v.category_id, name: v.name }));
const channelType = z.enum(["text", "voice", "announcement"]);
const voiceRoom = z
  .object({
    room_id: memberPathId,
    game: name,
    capacity: z.int().min(2).max(10).nullable(),
    recruitment_title: name.nullable(),
    reentry_denied: z.boolean().optional(),
    voice_participants: z.array(
      z
        .object({
          number: z.int().positive(),
          nickname: name,
          speak_lang: langSchema,
        })
        .transform((p) => ({
          number: p.number,
          nickname: p.nickname,
          speakLang: p.speak_lang,
        })),
    ),
  })
  .transform((v) => ({
    roomId: v.room_id,
    game: v.game,
    capacity: v.capacity,
    recruitmentTitle: v.recruitment_title,
    reentryDenied: v.reentry_denied,
    voiceParticipants: v.voice_participants,
  }));
const channel = z
  .object({
    channel_id: memberPathId,
    category_id: memberPathId.nullable(),
    name,
    type: channelType,
    participants: z.number().int().nonnegative().nullable(),
    langs: z.array(langSchema).nullable(),
    voice_room: voiceRoom.optional(),
  })
  .refine(
    ({ type, participants, voice_room: r }) =>
      !r ||
      (type === "voice" &&
        participants !== null &&
        (r.capacity === null || participants <= r.capacity) &&
        participants >= r.voiceParticipants.length &&
        new Set(r.voiceParticipants.map((p) => p.number)).size ===
          r.voiceParticipants.length),
  )
  .transform((v) => ({
    channelId: v.channel_id,
    categoryId: v.category_id,
    name: v.name,
    type: v.type,
    participants: v.participants,
    langs: v.langs,
    ...(v.voice_room && { voiceRoom: v.voice_room }),
  }));
/** 규칙이 없으면 null이다. 배포하는 동안 이전 서버는 규칙을 보내지 않는다. */
export const rulesFields = {
  rules: name.nullable().default(null),
  rules_version: z.int().nonnegative().default(0),
};
export const onboarding = z
  .object({
    ...rulesFields,
    rules_unread: z.boolean(),
    can_edit: z.boolean(),
    welcome_channel_id: memberPathId.nullable(),
    welcome_text: name.nullable(),
  })
  .transform((v) => ({
    rules: v.rules,
    rulesVersion: v.rules_version,
    rulesUnread: v.rules_unread,
    canEdit: v.can_edit,
    welcomeChannelId: v.welcome_channel_id,
    welcomeText: v.welcome_text,
  }));
export type Onboarding = z.infer<typeof onboarding>;
const detail = z
  .object({
    server,
    can_create_channel: z.boolean(),
    // 배포하는 동안 이전 서버는 이 값을 보내지 않고, 채널을 바꾸는 API도 없다.
    can_manage_channels: z.boolean().default(false),
    voice_rooms_enabled: z.boolean().optional(),
    categories: z.array(category),
    channels: z.array(channel),
    onboarding: onboarding.default({
      rules: null,
      rulesVersion: 0,
      rulesUnread: false,
      canEdit: false,
      welcomeChannelId: null,
      welcomeText: null,
    }),
  })
  .transform((v) => ({
    server: v.server,
    canCreateChannel: v.can_create_channel,
    canManageChannels: v.can_manage_channels,
    voiceRoomsEnabled: v.voice_rooms_enabled,
    categories: v.categories,
    channels: v.channels,
    onboarding: v.onboarding,
  }));
export type ServerDetail = z.infer<typeof detail>;

export type Server = z.infer<typeof server>;
/** 바꿀 값만 담는다. 대표 게임은 null이면 지운다. */
export type ServerChanges = Partial<
  Pick<Server, "name" | "game" | "visibility" | "membersCanInvite">
>;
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

/** 카테고리와 채널 구성만 복사한 새 서버를 만든다. */
export function copyServer(serverId: string, body: { name: string }) {
  return request("R067", server, { params: { server_id: serverId }, body });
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

export function renameChannel(channelId: string, body: { name: string }) {
  return request("R063", z.object({ channel_id: z.literal(channelId), name }), {
    params: { channel_id: channelId },
    body,
  });
}

export function deleteChannel(channelId: string) {
  return request("R064", z.undefined(), { params: { channel_id: channelId } });
}

/** 같은 탭에서 다른 계정으로 바꿔도 앞 계정의 서버가 보이지 않게 회원마다 따로 둔다. */
export function useServerKey() {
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

export function useUpdateServer(serverId: string) {
  const key = useServerKey();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ membersCanInvite, ...changes }: ServerChanges) =>
      request("R069", server, {
        params: { server_id: serverId },
        // 값이 undefined인 필드는 JSON에 실리지 않는다.
        body: { ...changes, members_can_invite: membersCanInvite },
      }),
    networkMode: "always",
    // 목록을 다시 받지 못해도 저장한 값이 보이게 한다.
    onSuccess: (saved) => {
      client.setQueryData<ServerDetail | null>(
        [...key, "detail", serverId],
        (old) => old && { ...old, server: saved },
      );
      client.setQueryData<{ items: Server[] }>(
        [...key, "list"],
        (old) =>
          old && {
            items: old.items.map((it) =>
              it.serverId === serverId ? saved : it,
            ),
          },
      );
    },
    // 저장된 뒤 응답만 끊겼을 수 있어 결과와 상관없이 다시 받는다.
    // 실패했으면 지금 값을 알 때까지 저장 중으로 두어 옛 값을 보고 고치지 못하게 한다.
    onSettled: (_saved, error) => {
      const again = client.invalidateQueries({ queryKey: key });
      return error ? again : undefined;
    },
  });
}

export function readServer(serverId: string, signal: AbortSignal) {
  return request(
    "R054",
    detail.refine(
      (d) =>
        d.server.serverId === serverId &&
        new Set(d.channels.map((c) => c.channelId)).size === d.channels.length,
    ),
    { params: { server_id: serverId }, signal },
  );
}
export function recruiting(channel: Channel) {
  return (
    !!channel.voiceRoom?.recruitmentTitle &&
    (channel.voiceRoom.capacity === null ||
      (channel.participants ?? 0) < channel.voiceRoom.capacity)
  );
}
const listed = ({ channels }: ServerDetail) =>
  JSON.stringify(channels.map((c) => [c.channelId, c.name]));

/** 지운 채널을 목록에서 바로 뺀다. 목록을 다시 받을 때까지 두면 서버의 첫 채널로 지운 채널을 또 연다. */
export function useForgetChannel(serverId: string) {
  const client = useQueryClient();
  const key = useServerKey();
  return (channelId: string) =>
    client.setQueryData<ServerDetail | null>(
      [...key, "detail", serverId],
      (old) =>
        old && {
          ...old,
          channels: old.channels.filter((c) => c.channelId !== channelId),
        },
    );
}

export function useServer(serverId: string | null, watch = false) {
  const key = useServerKey();
  const { data, error, isError, isPending, isFetchedAfterMount, refetch } =
    useQuery<ServerDetail | null>({
      ...options,
      queryKey: [...key, "detail", serverId],
      refetchInterval: (query) =>
        watch && query.state.data?.voiceRoomsEnabled ? 5000 : false,
      queryFn: async ({ signal, client, queryKey }) => {
        try {
          const next = await readServer(serverId ?? "", signal);
          const before = client.getQueryData<ServerDetail | null>(queryKey);
          // 알림 설정도 채널 이름을 따로 갖고 있다. 다른 사람이 바꾸거나 지우면 함께 다시 받는다.
          if (before && listed(before) !== listed(next))
            void client.invalidateQueries({
              queryKey: ["notification-settings"],
            });
          return next;
        } catch (error) {
          // 실패로 두면 전에 받은 채널이 남는다. 볼 권한을 잃은 것은 결과로 저장해 지운다.
          if (
            error instanceof ApiError &&
            (error.code === "FORBIDDEN" || error.status === 403)
          )
            return null;
          throw error;
        }
      },
      enabled: key[1] !== null && serverId !== null,
    });
  // 내 방은 다음 서버 목록 갱신을 기다리지 않고 방 소켓에서 받은 인원과 모집 상태를 쓴다.
  const current = useSession((s) => s.current?.roomId);
  const channel = useRoomSession((s) =>
    s.roomId === current &&
    s.connectionState === "connected" &&
    !s.left &&
    !s.authErrorCode &&
    !s.syncErrorCode
      ? s.room?.voiceChannel
      : undefined,
  );
  const participants = useRoomSession((s) =>
    channel?.serverId === serverId ? s.participants : null,
  );
  const channels =
    channel &&
    participants &&
    data?.channels.map((c) => {
      if (
        !c.voiceRoom ||
        c.channelId !== channel.channelId ||
        c.voiceRoom.roomId !== current
      )
        return c;
      const members = Object.values(participants);
      return {
        ...c,
        participants: members.length,
        langs: [...new Set(members.map((m) => m.speakLang))],
        voiceRoom: {
          ...c.voiceRoom,
          recruitmentTitle: channel.recruitmentTitle,
          game: channel.recruitmentGame ?? c.voiceRoom.game,
          voiceParticipants: c.voiceRoom.voiceParticipants.filter((p) =>
            members.some((m) => m.number === p.number),
          ),
        },
      };
    });
  const denied = data === null;
  return {
    data: data && channels ? { ...data, channels } : (data ?? undefined),
    denied,
    failed: isError && !denied,
    transient:
      error instanceof ApiError
        ? error.status >= 500 || error.status === 408 || error.status === 429
        : error instanceof TypeError || error instanceof DOMException,
    isPending,
    isFetchedAfterMount,
    refetch,
  };
}

export type OpenServer = {
  serverId: string;
  guest: boolean;
  owner?: boolean;
  denied?: boolean;
  retry?: () => void;
  pending: boolean;
  failed: boolean;
  /** 채널이 하나도 없는 서버를 열었다. 사라진 채널의 주소와 구분한다. */
  empty: boolean;
  canCreateChannel: boolean;
  name: string | undefined;
  /** 규칙이 생기거나 바뀐 뒤 아직 읽지 않았다. */
  rulesUnread: boolean;
  channel: Channel | undefined;
  channels?: Channel[];
};

/** 주소에 서버가 적혀 있을 때만 값이 있다. 새로고침하거나 주소를 다시 열어도 같은 서버와 채널을 고른다. */
export function useOpenServer(requireChannel = false): OpenServer | null {
  const [query] = useSearchParams();
  // 설정 화면에서는 누락된 주소를 첫 번째 채널로 대체하면 다른 채널을 수정할 수 있다.
  const valid =
    !requireChannel ||
    ["server_id", "channel_id"].every(
      (key) =>
        query.getAll(key).length === 1 &&
        memberPathId.safeParse(query.get(key)).success,
    );
  const serverId = valid ? query.get("server_id") : null;
  const channelId = query.get("channel_id");
  const member = useMember();
  const server = useServer(serverId, true);
  if (serverId === null) return null;
  const channels = server.data?.channels;
  return {
    serverId,
    guest: !member,
    owner:
      !!member &&
      member.userId === server.data?.server.ownerUserId &&
      (!server.failed || server.transient),
    retry: () => void server.refetch(),
    pending:
      server.isPending || (requireChannel && !server.isFetchedAfterMount),
    denied: server.denied,
    failed: server.failed,
    empty: channelId === null && channels?.length === 0,
    canCreateChannel: !!server.data?.canCreateChannel,
    name: server.data?.server.name,
    rulesUnread: !!server.data?.onboarding.rulesUnread,
    channels: server.data?.voiceRoomsEnabled ? channels : undefined,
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

export const channelPath = (
  serverId: string,
  { channelId, type }: Pick<Channel, "channelId" | "type">,
) => pathOf(type, { server_id: serverId, channel_id: channelId });

export const channelPermissionsPath = (serverId: string, channelId: string) =>
  "/screens/channel-settings?" +
  new URLSearchParams({ server_id: serverId, channel_id: channelId });

/** 가입할 때의 403. 다른 탭에서 로그인한 계정이 바뀌었다. */
export const accountChanged = (error: unknown) =>
  error instanceof ApiError && error.code === "FORBIDDEN";

/** 가입하는 사이에 규칙이 생겼거나 바뀌었다. */
export const rulesChanged = (error: unknown) =>
  error instanceof ApiError && error.code === "SERVER_RULES_NOT_AGREED";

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
    case "SERVER_BANNED":
      return "이 서버에서 차단되어 들어갈 수 없어요.";
    case "SERVER_RULES_NOT_AGREED":
      return "서버 규칙이 새로 생겼거나 바뀌었어요. 다시 읽고 동의해 주세요.";
    default:
      return "서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.";
  }
}
