import { ApiError } from "../../shared/api/client";
import { useInvitation } from "../onboarding/invitation";
import { leaveRoomCall } from "../room/roomCall";
import { useSession } from "../room/session";
import { saveSample } from "../voice/sample";
import { setGuest, updateMember } from "./account";
import { postLogout } from "./accountApi";
import { clearReturnPath } from "./returnPath";
import { useSignup } from "./signupDraft";

let closing = false;
/** 내가 고른 작업으로 서버가 방에서 내보내는 중이다. 퇴장 알림이 와도 화면을 옮기지 않는다. */
export const isClosingRoom = () => closing;

async function closingRoom(request: () => Promise<void>) {
  closing = true;
  try {
    await request();
    // 방 정보를 지우면 통화와 방 소켓도 함께 끊긴다.
    useSession.setState({ current: null });
  } finally {
    closing = false;
  }
}

/** 서버는 동의를 끄면 참여 중인 방에서 내보낸다. */
export function withdrawAiConsent() {
  return closingRoom(() => updateMember({ aiProcessing: false }));
}

export async function logout() {
  if (useSession.getState().current) leaveRoomCall();
  await closingRoom(async () => {
    try {
      await postLogout();
    } catch (error) {
      // 이미 끝난 세션이면 이 브라우저만 정리하면 된다.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
  });
  // 같은 브라우저를 쓰는 다음 사람에게 이전 회원의 초대와 목소리를 남기지 않는다.
  useInvitation.setState({ pending: null, failure: null });
  saveSample(null);
  clearReturnPath();
  useSignup.setState({ nickname: "" });
  setGuest();
}
