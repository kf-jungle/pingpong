import { create } from "zustand";
import { ApiError } from "../../shared/api/client";
import {
  fetchMe,
  patchMe,
  putPassword,
  type Member,
  type MemberChange,
} from "./accountApi";

type Account =
  | { status: "checking" }
  // expired는 쓰던 중에 로그인이 풀린 경우다. 처음 온 게스트와 다르게 안내한다.
  | { status: "guest"; expired: boolean }
  | { status: "member"; member: Member }
  | { status: "failed" };

export const useAccount = create<Account>(() => ({ status: "checking" }));

const replace = (account: Account) => useAccount.setState(account, true);

export function currentMember() {
  const account = useAccount.getState();
  return account.status === "member" ? account.member : null;
}
export function useMember() {
  return useAccount((s) => (s.status === "member" ? s.member : null));
}

const memberKey = "pingpong:member";
function wasMember() {
  try {
    return localStorage.getItem(memberKey) !== null;
  } catch {
    return false;
  }
}

export function setMember(member: Member) {
  replace({ status: "member", member });
  try {
    localStorage.setItem(memberKey, "1");
  } catch {
    // 표시를 남기지 못하면 세션 교체와 겹쳤을 때 자동으로 재시도하지 않을 뿐이다.
    return;
  }
}

export function setGuest(expired = false) {
  replace({ status: "guest", expired });
  try {
    localStorage.removeItem(memberKey);
  } catch {
    // 저장소가 막혀 있으면 표시도 저장되지 않았다.
    return;
  }
}

// 비밀번호가 틀려도 401이지만 로그인은 그대로다.
const loggedOut = (error: unknown) =>
  error instanceof ApiError &&
  error.status === 401 &&
  error.code !== "LOGIN_FAILED";

/** 회원 기능이 로그인 만료로 거절되면 이후 화면도 게스트로 맞춘다. */
export function noteLoginRequired(error: unknown) {
  if (loggedOut(error) && currentMember()) setGuest(true);
}

async function readMe() {
  try {
    return await fetchMe();
  } catch (error) {
    if (!wasMember()) throw error;
    // 다른 탭이 세션 ID를 바꾸는 순간과 겹치면 회원의 요청도 거절된다. 새 쿠키를 받을 시간을 준다.
    await new Promise((resolve) => setTimeout(resolve, 700));
    return fetchMe();
  }
}

let checking: Promise<void> | null = null;
export function checkAccount() {
  checking ??= readMe()
    .then(setMember, (error: unknown) => {
      if (loggedOut(error)) setGuest(!!currentMember());
      // 서버 오류를 게스트로 보면 회원이 게스트로 입장한다. 이미 확인한 상태는 그대로 둔다.
      else if (useAccount.getState().status === "checking")
        replace({ status: "failed" });
    })
    .finally(() => {
      checking = null;
    });
  return checking;
}

export function retryAccount() {
  replace({ status: "checking" });
  void checkAccount();
}

/** 다른 탭에서 로그인하거나 로그아웃하면 이 탭의 상태도 다시 확인한다. */
export function watchAccount() {
  const changed = (event: StorageEvent) => {
    if (event.key === memberKey) void checkAccount();
  };
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

export async function updateMember(change: MemberChange) {
  try {
    setMember(await patchMe(change));
  } catch (error) {
    noteLoginRequired(error);
    throw error;
  }
}

/** 비밀번호가 없는 Google 회원은 현재 비밀번호 없이 처음 정한다. */
export async function updatePassword(change: {
  current?: string;
  next: string;
}) {
  try {
    await putPassword(change.next, change.current);
  } catch (error) {
    noteLoginRequired(error);
    throw error;
  }
  const member = currentMember();
  if (member) setMember({ ...member, hasPassword: true });
}

/**
 * 회원으로 입장하기 직전에 로그인과 동의를 다시 확인한다.
 * 세션이 끝난 채 입장을 요청하면 서버가 오류 없이 새 게스트로 입장시킨다.
 */
export async function prepareMemberEntry(allowConsentUpdate = true) {
  const before = currentMember();
  if (!before) return;
  try {
    const member = await fetchMe();
    if (currentMember()?.userId !== before.userId)
      throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
    setMember(member);
    if (member.userId !== before.userId)
      throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
    if (member.aiProcessing === true) return;
    // 다른 기기에서 동의를 껐다면 이 화면에서는 아직 다시 묻지 않았다.
    if (!allowConsentUpdate || before.aiProcessing === true)
      throw new ApiError("CONSENT_REQUIRED", 0);
    const saved = await patchMe({
      aiProcessing: true,
      expectedUserId: before.userId,
    });
    if (
      currentMember()?.userId !== before.userId ||
      saved.userId !== before.userId
    )
      throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
    setMember(saved);
  } catch (error) {
    // 이전 계정의 늦은 401 응답으로 새 계정을 로그아웃시키지 않는다.
    if (currentMember()?.userId !== before.userId)
      throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
    noteLoginRequired(error);
    // 입장을 요청하기 전의 실패다. 상태 0으로 바꿔 방이 이미 만들어졌을 수 있다고 안내하지 않는다.
    if (loggedOut(error)) throw new ApiError("LOGIN_REQUIRED", 0);
    if (error instanceof ApiError && error.code === "CONSENT_REQUIRED")
      throw error;
    throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
  }
}

/** 입장하면 서버가 이 언어를 계정의 마지막 언어로 저장한다. */
export function noteEntryLanguages({
  speakLang,
  listenLang,
}: Pick<Member, "speakLang" | "listenLang">) {
  const member = currentMember();
  // 방 프로필에는 계정에 반영하지 않는 별명과 이번 입장의 동의도 들어 있다.
  if (member)
    replace({ status: "member", member: { ...member, speakLang, listenLang } });
}

/** 다른 기기에서 바꾼 활동 상태를 반영한다. */
export function noteStatus(userId: string, status: string) {
  const member = currentMember();
  if (member?.userId === userId && member.status !== status)
    replace({ status: "member", member: { ...member, status } });
}

export const leaveRoomFirst =
  "이 브라우저가 방에 참여 중이에요. 기존 방으로 돌아가 나온 뒤 다시 로그인해 주세요.";

export function accountError(
  error: unknown,
  fallback = "저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.",
) {
  const messages: Record<string, string> = {
    NICKNAME_TAKEN: "이미 쓰고 있는 닉네임이에요. 다른 닉네임을 골라 주세요.",
    INVALID_REQUEST: "입력 내용을 확인해 주세요.",
    CONSENT_REQUIRED: "필수 항목에 동의해 주세요.",
    CODE_INVALID:
      "인증번호가 맞지 않거나 만료됐어요. 다시 확인하거나 새로 받아 주세요.",
    PASSWORD_NOT_ALLOWED:
      "너무 흔하거나 이메일과 같아서 쓸 수 없는 비밀번호예요. 다른 비밀번호를 정해 주세요.",
    LEAVE_ROOM_FIRST: leaveRoomFirst,
    LOGIN_REQUIRED: "로그인이 풀렸어요. 다시 로그인해 주세요.",
    TOO_MANY_REQUESTS: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
  };
  return (
    (error instanceof ApiError &&
      Object.hasOwn(messages, error.code) &&
      messages[error.code]) ||
    fallback
  );
}
