import { create } from "zustand";
import { z } from "zod";
import { currentMember } from "../account/account";
import { useAudio } from "../call/audioSettings";
import { talkKeyLabel } from "../call/pushToTalk";

export const actions = {
  agent: "AI 에이전트 호출",
  mic: "마이크 켜기 · 끄기",
  listen: "듣기 켜기 · 끄기",
  translate: "내 통역 켜기 · 끄기",
  overlay: "게임 오버레이 표시 · 숨기기",
};
export type Action = keyof typeof actions;
export type Keys = Record<Action, string>;
export const ids = Object.keys(actions) as Action[];
export const defaults: Keys = {
  agent: "F7",
  mic: "",
  listen: "F10",
  translate: "F9",
  overlay: "",
};
const allowed =
  /^(?:(?:CommandOrControl\+|Alt\+)(?:Shift\+)?[A-Z0-9]|F(?:[1-46-9]|10|1[3-9]|20))$/;
const reserved =
  /^(?:CommandOrControl\+(?:[DHKMOQU0-9]|(?:Shift\+)?[ABCFILNPRSTVWXYZ])|Alt\+(?:Shift\+)?[DFS])$/;
const key = z
  .string()
  .refine((k) => !k || (allowed.test(k) && !reserved.test(k)));
const schema = z.object({
  theme: z.enum(["system", "light", "dark"]),
  size: z.enum(["small", "normal", "large"]),
  keys: z
    .object({ agent: key, mic: key, listen: key, translate: key, overlay: key })
    .refine((keys) => {
      const taken = Object.values(keys).filter(Boolean);
      return taken.length === new Set(taken).size;
    }),
});
export type Preferences = z.infer<typeof schema>;
export const initial: Preferences = {
  theme: "system",
  size: "normal",
  keys: defaults,
};
export const ownerKey = () =>
  "pingpong.display.v1:" +
  (currentMember() ? "member:" + currentMember()?.userId : "guest");

export function readDevice(owner: string): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(owner) ?? "null");
    if (!saved || typeof saved !== "object") return initial;
    // 한 키가 손상되거나 예약 키가 되어도 직접 해제한 호출 키는 되살리지 않는다.
    if (!saved.keys || typeof saved.keys !== "object") return initial;
    const keys = { ...defaults };
    const taken = new Set<string>();
    for (const id of ids) {
      const parsed = key.safeParse(saved.keys?.[id]);
      const value = parsed.success ? parsed.data : "";
      keys[id] = taken.has(value) ? "" : value;
      if (value) taken.add(value);
    }
    return {
      theme: schema.shape.theme.catch("system").parse(saved.theme),
      size: schema.shape.size.catch("normal").parse(saved.size),
      keys,
    };
  } catch {
    return initial;
  }
}

export const useDevice = create<{
  owner: string;
  prefs: Preferences;
  unavailable: Action[];
  editing: Action | "ptt" | null;
  warning: string;
  busy: boolean;
}>(() => ({
  owner: "",
  prefs: initial,
  unavailable: [],
  editing: null,
  warning: "",
  busy: false,
}));

export function saveDevice(change: Partial<Preferences>) {
  const { owner, prefs } = useDevice.getState();
  if (!owner || owner !== ownerKey()) return;
  const next = { ...prefs, ...change };
  let warning = "";
  try {
    localStorage.setItem(owner, JSON.stringify(next));
  } catch {
    warning = "이 기기에 저장할 수 없어 이번 접속에만 적용해요.";
  }
  useDevice.setState({ prefs: next, warning });
}

export function accelerator(e: KeyboardEvent) {
  if (
    e.isComposing ||
    (e.ctrlKey && e.metaKey) ||
    (e.altKey && (e.ctrlKey || e.metaKey))
  )
    return "";
  const base = e.code.replace(/^(Key|Digit)/, "");
  const k =
    (e.ctrlKey || e.metaKey ? "CommandOrControl+" : e.altKey ? "Alt+" : "") +
    (e.shiftKey ? "Shift+" : "") +
    base;
  return key.safeParse(k).success ? k : "";
}
export function useAgentKey() {
  const keys = useDevice((s) => s.prefs.keys);
  const talkKey = useAudio((s) => s.talkKey);
  return label(effective(keys, talkKey).agent);
}
export function label(k: string) {
  return k
    .replace(
      "CommandOrControl",
      /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl",
    )
    .replaceAll("+", " + ");
}
export function conflict(keys: Keys, code: string) {
  if (!code) return undefined;
  return ids.find(
    (id) => keys[id] && keys[id].split("+").at(-1) === talkKeyLabel(code),
  );
}
export function effective(keys: Keys, code: string): Keys {
  const next = { ...keys };
  for (const id of ids)
    if (code && next[id].split("+").at(-1) === talkKeyLabel(code))
      next[id] = "";
  return next;
}

declare global {
  interface Window {
    pingpongDesktop?: Desktop;
  }
}
export interface Desktop {
  call(active: boolean): void;
  screenShare?: boolean;
  watchKey?(code: string | null): Promise<boolean>;
  onKey?(listener: (down: boolean) => void): void;
  shortcuts?(keys: Keys | null, strict: boolean | Action): Promise<Action[]>;
  onShortcut?(listener: (id: Action, key: string) => void): () => void;
  toggleOverlay?(): void;
  agentStatus?(
    status: "ready" | "press" | "muted" | "busy" | "failed" | null,
    ms: number,
  ): void;
}

export async function changeKeys(
  keys: Keys,
  changed?: Action,
): Promise<string> {
  const { owner, busy } = useDevice.getState();
  if (busy) return "저장 중이에요. 잠시 뒤에 다시 시도해 주세요.";
  if (!schema.shape.keys.safeParse(keys).success)
    return "다른 동작에서 쓰는 키예요. 다른 키를 눌러 주세요.";
  const { talkKey } = useAudio.getState();
  if (
    changed &&
    keys[changed] &&
    effective(keys, talkKey)[changed] !== keys[changed]
  )
    return "눌러서 말하기에 지정된 키예요.";
  const next = effective(keys, talkKey);
  useDevice.setState({ busy: true });
  try {
    const api = window.pingpongDesktop;
    const failed = (await api?.shortcuts?.(next, changed ?? true)) ?? [];
    if (owner !== useDevice.getState().owner) return "";
    if (failed.length)
      return (
        label(next[failed[0]]) +
        " 키를 등록할 수 없어요. 기존 설정을 유지합니다."
      );
    saveDevice({ keys });
    return "";
  } catch {
    return "단축키 등록에 실패했어요. 기존 설정을 유지합니다.";
  } finally {
    useDevice.setState({ busy: false });
  }
}
