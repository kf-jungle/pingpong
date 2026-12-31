import { create } from "zustand";
import { ApiError } from "../../shared/api/client";
import { useSession } from "../room/session";
import { notify, read, update } from "../../app/store";
import type { ScreenId } from "../../app/screens";
import {
  invitePath,
  isReentryDenied,
  previewInvite,
  roomError,
  type Preview,
} from "../room/roomApi";
export { invitePreview } from "../room/roomApi";

export const useInvitation = create<{
  pending: {
    code: string;
    preview?: Preview;
    denial?: ApiError;
    originKey?: string;
  } | null;
  failure: { code: string; expired: boolean } | null;
}>(() => ({ pending: null, failure: null }));

let activePreview: AbortController | undefined;

export function cancelInvitePreview() {
  activePreview?.abort();
  activePreview = undefined;
}

export function isPartyInvite(code: string) {
  return code === "demo-party-invite";
}

export async function checkInvite(
  go: ((id: ScreenId) => void) & { current?: ScreenId; from?: ScreenId },
) {
  cancelInvitePreview();
  const { code, inviteActive, inviteCode, inviteUntil } = read();
  useInvitation.setState({ pending: null, failure: null });
  update({ invitePreview: null });
  if (isPartyInvite(code)) {
    update({ preview: 5 });
    go("code-ok");
    return;
  }
  // 서버 시안의 영숫자 코드만 로컬에서 처리한다.
  if (
    !/^\d{6}$/.test(code) &&
    (code === "7K2M9Q" ||
      (inviteActive &&
        code === inviteCode.replace("-", "") &&
        (!inviteUntil || inviteUntil > Date.now())))
  ) {
    go("code-ok");
    return;
  }
  const link = code.match(invitePath);
  if (!/^\d{6}$/.test(code) && !link) {
    useInvitation.setState({ failure: { code, expired: false } });
    go("code-error");
    return;
  }
  // 이미 참여 중이면 방 정보와 대조한 뒤 복귀하거나 다른 방 입장을 막는다.
  if (useSession.getState().current) {
    useInvitation.setState({ pending: { code: link?.[1] ?? code } });
    go("code-ok");
    return;
  }
  const path = window.location.pathname;
  const controller = new AbortController();
  activePreview = controller;
  // 같은 화면과 코드로 돌아와도 이전 요청의 성공·실패가 적용되면 안 된다.
  const isCurrent = () =>
    activePreview === controller &&
    code === read().code &&
    path === window.location.pathname;
  try {
    const preview = await previewInvite(link?.[1] ?? code, controller.signal);
    if (!isCurrent()) return;
    // 로그인 화면의 숫자 코드 입장은 기존 게스트 약관과 통화 설정을 유지한다.
    const onboarding =
      go.current === "login" ||
      ((go.current === "code" || go.current === "code-error") &&
        go.from !== "home");
    if (!link && onboarding) {
      update({ invitePreview: { ...preview, code } });
    } else {
      useInvitation.setState({ pending: { code: link?.[1] ?? code, preview } });
    }
    go("code-ok");
  } catch (error) {
    if (!isCurrent()) return;
    if (isReentryDenied(error)) {
      useInvitation.setState({
        pending: { code: link?.[1] ?? code, denial: error },
      });
      go("code-ok");
      return;
    }
    if (
      error instanceof ApiError &&
      ["INVITE_NOT_FOUND", "INVITE_EXPIRED", "MISSING_PARAMETER"].includes(
        error.code,
      )
    ) {
      useInvitation.setState({
        failure: { code, expired: error.code === "INVITE_EXPIRED" },
      });
      go("code-error");
      return;
    }
    notify(roomError(error));
  } finally {
    if (activePreview === controller) activePreview = undefined;
  }
}
