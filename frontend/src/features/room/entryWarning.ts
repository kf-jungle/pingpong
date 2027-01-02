import { z } from "zod";

type Action = "create" | "join";
const pendingEntry = z.object({
  id: z.uuidv4(),
  target: z.string(),
  request: z.string(),
});
type Pending = z.infer<typeof pendingEntry>;
// 기존 탭에 저장된 경고는 유지하되 요청을 특정할 수 없으므로 복구에는 사용하지 않는다.
type Warning = Pending | true | null;
const memory = new Map<Action, Warning>();
let joinRevision = 0;

export const entryWarning = {
  create:
    "이전 방 생성 결과를 확인할 수 없어요. 같은 설정과 프로필로 다시 시도하세요. 입력을 바꾸면 새 방이 만들어질 수 있어요.",
  join: "이전 입장 결과를 확인할 수 없어요. 같은 초대와 프로필로 다시 시도하세요.",
};

function readWarning(action: Action): Warning {
  if (memory.has(action)) return memory.get(action) ?? null;
  try {
    const raw = sessionStorage.getItem("pingpong:entry:" + action);
    if (!raw) return null;
    return pendingEntry.safeParse(JSON.parse(raw)).data ?? true;
  } catch {
    return null;
  }
}

function saveWarning(action: Action, value: Warning) {
  if (action === "join") joinRevision++;
  memory.set(action, value);
  try {
    const key = "pingpong:entry:" + action;
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {
    // 저장소가 차단된 환경에서는 화면 이동까지만 보호할 수 있다.
    return;
  }
}

export function needsConfirmation(action: Action) {
  return !!readWarning(action);
}

// 초대 코드나 프로필 원문은 저장하지 않는다. 실제 본인 확인은 서버 세션으로 한다.
async function digest(id: string, value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify([id, value]));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}

export async function canRetryInvite(code: string) {
  const previous = readWarning("join");
  return (
    !!previous &&
    previous !== true &&
    previous.target === (await digest(previous.id, code))
  );
}

export async function clearDeniedInvite(code: string) {
  // 같은 요청 ID로 다시 입장할 수도 있어 해시를 계산하는 동안 갱신된 경고는 남긴다.
  const revision = joinRevision;
  const matches = await canRetryInvite(code).catch(() => false);
  if (matches && revision === joinRevision) saveWarning("join", null);
}

/** @param requestId 여러 탭이 같은 방을 만들 때처럼 요청 ID가 정해져 있으면 넘긴다. */
export async function beginEntry(
  body: object,
  code?: string,
  requestId?: string,
) {
  const action = code ? "join" : "create";
  const previous = readWarning(action);
  const request = [code, body];
  let pending = previous;
  if (
    requestId ||
    !pending ||
    pending === true ||
    pending.request !== (await digest(pending.id, request))
  ) {
    const id = requestId ?? crypto.randomUUID();
    pending = {
      id,
      target: code ? await digest(id, code) : "",
      request: await digest(id, request),
    };
  }
  // 전송 도중 새로고침해도 같은 요청 ID를 사용한다.
  saveWarning(action, pending);
  return {
    id: pending.id,
    complete: () => saveWarning(action, null),
    rejected: () => saveWarning(action, previous),
  };
}
