import {
  emptyConsent,
  prepareEntry,
  type Consent,
  type Language,
  type MicStatus,
  type RoomEntry,
  type GuestDecision,
} from "../features/onboarding/consent";
import { create } from "zustand";
import type { ScreenId } from "./screens";
import type { avatars } from "./fixtures";

export type ParticipantId = keyof typeof avatars;
export const people = {
  me: ["도윤", "KO"],
  alex: ["Alex", "EN"],
  mia: ["Mia", "EN"],
  ken: ["Kenji", "JA"],
  seo: ["서아", "KO"],
  haru: ["Haruto", "JA"],
  min: ["민재", "KO"],
  zoe: ["Zoe", "EN"],
  yu: ["小雨", "ZH"],
  hr: ["하람", "KO"],
} as const;
export type Room = {
  server?: string;
  id: number;
  name: string;
  capacity: number;
  members: ParticipantId[];
  stage?: boolean;
  temporary?: boolean;
  title?: string;
  details?: string;
  listed?: boolean;
  access?: string;
  original?: string;
};
const rooms: Room[] = [
  { id: 4, name: "로비", capacity: 8, members: ["alex", "me"] },
  {
    id: 5,
    name: "스쿼드 1",
    capacity: 4,
    members: ["mia", "ken", "seo"],
    listed: true,
    title: "랭크 스쿼드",
    details: "짧게 브리핑하면서 같이 순위를 올려 봐요.",
    original: "Ranked squad · Let’s keep comms short and climb together.",
  },
  { id: 6, name: "스쿼드 2", capacity: 4, members: [] },
  {
    id: 8,
    name: "도윤의 파티",
    capacity: 2,
    members: ["haru"],
    temporary: true,
    listed: true,
    title: "가볍게 듀오",
    details: "승패 상관없이 편하게 한 판 해요.",
    original: "気軽にデュオしませんか？",
  },
  {
    id: 7,
    name: "주간 작전 회의",
    capacity: 50,
    members: ["min", "zoe"],
    stage: true,
  },
];
export function recruiting(r: Room) {
  return r.listed && r.members.length < r.capacity;
}
const defaultServer = "배틀그라운드";
export const servers = [
  defaultServer,
  "오버워치 2",
  "발로란트",
  "리그 오브 레전드",
  "로스트아크",
  "마인크래프트",
  "새벽 배그단",
  "어센트 연구소",
  "Night Owls",
  "주말 원정대",
  "开黑小队",
];
export const defaultMix = { volume: 100, muted: false, translated: true };
type Mix = typeof defaultMix;
export type Message = { id: number; text: string; at: string };
export type Term = {
  word: string;
  meaning: string;
  scope: string;
  roomId?: number;
  server?: string;
};
export type PostRef = {
  id: string;
  text: string;
  author: string;
  room: string;
};
export type PostChange = {
  deleted?: boolean;
  edited?: string;
  pinned?: boolean;
  likes?: Record<string, boolean>;
};
type State = {
  shareTitle: string;
  shareQuality: string;
  shareRate: string;
  inviteCode: string;
  inviteActive: boolean;
  inviteUntil: number | null;
  inviteTtl: string;
  inviteSequence: number;

  posts: Record<string, PostChange>;
  thread: PostRef | null;
  editPost: { target: PostRef; remove: boolean; translation?: boolean } | null;

  channelLists: Record<string, string[]>;
  games: Record<string, string>;
  approvals: ParticipantId[];
  recordMembers: ParticipantId[];
  pendingConsent: "rec-wait" | "rec-me" | "rec-alex" | "rec-join";
  consent: Consent;
  nickname: string;
  speakLang: Language;
  listenLang: Language;
  micStatus: MicStatus;
  roomEntry: (RoomEntry & { session?: never }) | null;
  // 숫자 초대 통화의 표시 정보만 연결한다. 실제 동의와 토큰은 useSession에서 관리한다.
  invitedCall: {
    roomId: string;
    participantId: string;
    nickname: string;
  } | null;
  glossaryOrigin: ScreenId;
  stageRequest: boolean;
  stageDecision: "pending" | "accepted" | "dismissed";

  server: string;
  rooms: Room[];
  current: number | null;
  preview: number;
  channel: string;
  channels: string[];
  menu: boolean;
  folded: boolean;
  mic: boolean;
  micRequest: symbol | null;
  micError: string | null;
  listening: boolean;
  translated: boolean;
  cc: boolean;
  sharing: boolean;
  status: string;
  peer: ParticipantId;
  privateCaptions: boolean;
  privateChat: boolean;
  settingsChannel: string;
  selected: ParticipantId;
  mix: Partial<Record<ParticipantId, Mix>>;
  messages: Record<string, Message[]>;
  drafts: Record<string, string>;
  code: string;
  invitePreview: {
    code: string;
    name: string;
    capacity: number;
    participants: number;
  } | null;
  guest: boolean;
  commandQuery: string | null;
  agent: boolean;
  command: string;
  record: "off" | "waiting" | "live";
  notice: string;
  requested: string[];
  fixed: string;
  terms: Term[];
  editing: string;
};
export const initial: State = {
  shareTitle: "",
  shareQuality: "1080p",
  shareRate: "60",
  inviteCode: "4V7-G6N",
  inviteActive: true,
  inviteUntil: null,
  inviteTtl: "24",
  inviteSequence: 0,

  approvals: [],
  recordMembers: [],
  posts: {},
  thread: null,
  editPost: null,
  channelLists: {},
  games: {},
  pendingConsent: "rec-wait",
  consent: emptyConsent,
  nickname: "손님 4821",
  speakLang: "ko",
  listenLang: "ko",
  micStatus: "idle",
  roomEntry: null,
  invitedCall: null,
  glossaryOrigin: "party-call",
  stageRequest: false,
  stageDecision: "pending",
  server: defaultServer,
  rooms,
  current: 4,
  preview: 5,
  channel: "일반",
  channels: ["일반", "잡담"],
  menu: false,
  folded: false,
  mic: false,
  micRequest: null,
  micError: null,
  listening: true,
  translated: true,
  cc: true,
  sharing: false,
  status: "",
  peer: "alex",
  privateCaptions: true,
  privateChat: false,
  settingsChannel: "",
  selected: "alex",
  mix: {},
  messages: {},
  drafts: {},
  code: "",
  invitePreview: null,
  guest: false,
  commandQuery: null,
  agent: false,
  command: "",
  record: "off",
  notice: "",
  requested: [],
  fixed: "",
  terms: [
    { word: "빨간 창고", meaning: "북쪽에 있는 보급 창고", scope: "server" },
    {
      word: "노란 집",
      meaning: "창문이 많은 2층 건물",
      scope: "room",
      roomId: 4,
    },
  ],
  editing: "",
};
// 시안 분기가 제거된 배포 코드에서는 저장소를 만들거나 속성을 읽지 않는다.
export const useDemo = /* @__PURE__ */ create<State>(() => initial);
export const read = () => useDemo.getState();
export const update = /* @__PURE__ */ (() => useDemo.setState)();

export function useRoomPeople() {
  const entry = useDemo((s) => s.invitedCall ?? s.roomEntry);
  const speakLang = useDemo((s) => s.speakLang);
  if (!entry) return people;
  return { ...people, me: [entry.nickname, speakLang.toUpperCase()] as const };
}
export function serverRooms(s: State) {
  return s.rooms.filter((r) => (r.server ?? servers[0]) === s.server);
}
export function switchServer(name: string) {
  const s = read();
  if (!name || name === s.server) return;
  const lists = { ...s.channelLists, [s.server]: s.channels };
  const channels = Object.hasOwn(lists, name) ? lists[name] : initial.channels;
  const lobby = serverRooms({ ...s, server: name })[0];
  const nextId = Math.max(...s.rooms.map((r) => r.id)) + 1;
  update({
    server: name,
    channelLists: lists,
    channels,
    channel: channels[0],
    thread: null,
    editPost: null,
    preview: lobby?.id ?? nextId,
    rooms: lobby
      ? s.rooms
      : [
          ...s.rooms,
          { id: nextId, name: "로비", server: name, capacity: 8, members: [] },
        ],
  });
}
export function activeGame(s: State) {
  return Object.hasOwn(s.games, s.server) ? s.games[s.server] : s.server;
}
export function inScope(t: Term, s: State) {
  if (t.scope === "room")
    return (
      t.roomId === s.current &&
      s.current !== null &&
      serverRooms(s).some((r) => r.id === t.roomId)
    );
  return t.scope === "personal" || (t.server ?? servers[0]) === s.server;
}
export function scopedTerm(word: string, meaning: string, scope: string): Term {
  const { current, server } = read();
  return {
    word,
    meaning,
    scope,
    roomId: scope === "room" ? (current ?? undefined) : undefined,
    server,
  };
}
export function notify(notice: string) {
  update({ notice });
}
export function setMix(id: ParticipantId, patch: Partial<Mix>) {
  update((s) => ({
    mix: { ...s.mix, [id]: { ...defaultMix, ...s.mix[id], ...patch } },
  }));
}
export function send(key: string, text: string) {
  if (text.startsWith("/")) {
    update({
      agent: true,
      command: text,
      commandQuery: text === "/" ? "" : null,
    });
    return;
  }
  const message = { text, id: Date.now(), at: new Date().toISOString() };
  update((s) => ({
    messages: { ...s.messages, [key]: [...(s.messages[key] ?? []), message] },
  }));
}
// 방 이동과 임시방 정리를 한 번에 처리해 사이드바와 모집 목록이 함께 바뀐다.
export function move(id: number | null, available = read().rooms): ScreenId {
  return moveToRoom(id, available, null);
}

export function enterGuestRoom(decision: GuestDecision): ScreenId {
  const s = read();
  const entry = prepareEntry({ ...s, ...decision });
  if (!entry) return "guest-check";
  return moveToRoom(s.preview, s.rooms, entry);
}

// 화면용 숫자 키와 서버의 문자열 방 ID를 분리한다. 시연 참여자를 실제 방에 섞지 않는다.
export function enterInvitedRoom(
  entry: RoomEntry & { session: NonNullable<RoomEntry["session"]> },
  invite: NonNullable<State["invitePreview"]>,
): ScreenId {
  const s = read();
  const id = Math.max(...s.rooms.map((r) => r.id)) + 1;
  const room: Room = {
    id,
    server: s.server,
    name: invite.name,
    capacity: invite.capacity,
    members: [],
    temporary: true,
  };
  const { roomId, participantId } = entry.session;
  return moveToRoom(id, [...s.rooms, room], null, {
    roomId,
    participantId,
    nickname: entry.nickname,
  });
}

function moveToRoom(
  id: number | null,
  available: Room[],
  entry: State["roomEntry"],
  invitedCall: State["invitedCall"] = null,
): ScreenId {
  const s = read();
  const room = available.find((r) => r.id === id);
  if (id !== null) {
    if (!room) return "error-closed";
    if (!room.members.includes("me")) {
      if (room.members.length >= room.capacity) return "error-closed";
      if (room.access === "친구만") return "error-friends";
      if (room.access === "초대받은 사람만") return "error-private";
      if (s.guest && !entry && !invitedCall) {
        update({ preview: id, consent: emptyConsent, micStatus: "idle" });
        return "guest-check";
      }
    }
  }
  const next = available
    .map((r): Room => {
      if (r.id === id)
        return r.members.includes("me")
          ? r
          : { ...r, members: [...r.members, "me"] };
      return r.members.includes("me")
        ? { ...r, members: r.members.filter((p) => p !== "me") }
        : r;
    })
    .filter((r) => !r.temporary || r.members.length);
  const cleanup: Partial<State> = {};
  if (s.current !== null && !next.some((r) => r.id === s.current)) {
    const roomKey = "voice/" + s.current;
    // 원글 및 중첩된 답글만 지우고 번호 앞자리가 같은 다른 방은 유지한다.
    const belongs = (key: string) => {
      const path = key.replace(/^(thread\/)+/, "");
      return path === roomKey || path.startsWith(roomKey + "/");
    };
    function remaining<T>(items: Record<string, T>) {
      return Object.fromEntries(
        Object.entries(items).filter(([key]) => !belongs(key)),
      );
    }
    cleanup.messages = remaining(s.messages);
    cleanup.drafts = remaining(s.drafts);
    cleanup.posts = remaining(s.posts);
    if (s.thread && belongs(s.thread.id)) cleanup.thread = null;
    if (s.editPost && belongs(s.editPost.target.id)) cleanup.editPost = null;
  }
  update({
    rooms: next,
    terms: s.terms.filter(
      (t) => t.scope !== "room" || next.some((r) => r.id === t.roomId),
    ),
    current: id,
    ...(entry || invitedCall || s.current !== id
      ? { mic: false, micRequest: null, micError: null }
      : {}),
    ...(entry || invitedCall
      ? {
          guest: true,
          roomEntry: entry,
          invitedCall,
          consent: emptyConsent,
          micStatus: "idle",
        }
      : s.current !== id
        ? { roomEntry: null, invitedCall: null }
        : {}),
    preview: id ?? s.current ?? 5,
    ...cleanup,
    ...(s.current === id
      ? {}
      : {
          sharing: false,
          record: "off",
          approvals: [],
          recordMembers: [],
          pendingConsent: "rec-wait",
          requested: [],
          fixed: "",
        }),
  });
  return id === null
    ? "call-leave"
    : room?.stage
      ? "channel-stage"
      : s.cc
        ? "party-call"
        : "no-cc";
}
export function createParty(form: FormData): ScreenId | undefined {
  const s = read();
  const title = String(form.get("room") ?? "").trim();
  if (!title) {
    notify("파티 이름을 입력해 주세요.");
    return;
  }
  const temporary = form.get("room-type") !== "existing";
  const current = temporary
    ? undefined
    : serverRooms(s).find(
        (r) =>
          !r.stage &&
          !r.temporary &&
          !r.listed &&
          r.id === Number(form.get("existing")),
      );
  if (!temporary && !current) return "error-closed";
  const capacity = Number(form.get("capacity"));
  if (
    current &&
    current.members.filter((id) => id !== "me").length >= capacity
  ) {
    notify("현재 참여자보다 큰 정원을 선택해 주세요.");
    return;
  }
  const id = current?.id ?? Math.max(...s.rooms.map((r) => r.id)) + 1;
  const room: Room = {
    server: s.server,
    id,
    title,
    capacity,
    temporary,
    name: current?.name ?? title,
    members: [...(current?.members.filter((p) => p !== "me") ?? []), "me"],
    listed: form.has("listing"),
    access: String(form.get("access")),
    details: String(form.get("details") ?? ""),
  };
  const next = current
    ? s.rooms.map((r) => (r.id === id ? room : r))
    : [...s.rooms, room];
  move(id, next);
  return "party-invite";
}
