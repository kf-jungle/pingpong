import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { sessionFetch } from "../../shared/api/session";
import { currentMember } from "../account/account";
import { fetchMe } from "../account/accountApi";

export type ReportTarget =
  | {
      kind: "USER";
      id: string;
      label: string;
      channelId?: string;
      direct?: boolean;
    }
  | {
      kind: "MESSAGE";
      id: string;
      label: string;
      authorId: string;
      channelId: string;
      direct: boolean;
      preview: string;
      inviteRoomName?: string;
    }
  | { kind: "SERVER"; id: string; label: string }
  | {
      kind: "VOICE";
      participantId: string;
      roomId: string;
      serverVoice: boolean;
      label: string;
    };

export const reasonLabels = {
  ABUSIVE_LANGUAGE: "욕설 및 비방",
  HARASSMENT: "괴롭힘 및 따돌림",
  HATE_SPEECH: "혐오 및 차별 발언",
  SEXUAL_HARASSMENT: "성희롱 및 성적 발언",
  THREAT: "협박 및 위협",
  IMPERSONATION: "사칭",
  DISRUPTIVE_BEHAVIOR: "고의적인 통화 및 게임 방해",
  SEXUAL_CONTENT: "부적절한 성적 콘텐츠",
  SPAM: "도배 및 광고",
  SCAM: "사기 및 피싱",
  PRIVACY_VIOLATION: "개인정보 유출",
  ILLEGAL_ACTIVITY: "불법 행위",
  INAPPROPRIATE_CONTENT: "부적절한 서버 이름 및 콘텐츠",
  OTHER: "기타",
};

export type Reason = keyof typeof reasonLabels;
export const reportReasons: Record<
  Exclude<ReportTarget["kind"], "VOICE">,
  Reason[]
> = {
  USER: [
    "ABUSIVE_LANGUAGE",
    "HARASSMENT",
    "HATE_SPEECH",
    "SEXUAL_HARASSMENT",
    "THREAT",
    "IMPERSONATION",
    "DISRUPTIVE_BEHAVIOR",
    "OTHER",
  ],
  MESSAGE: [
    "ABUSIVE_LANGUAGE",
    "HATE_SPEECH",
    "SEXUAL_CONTENT",
    "SPAM",
    "SCAM",
    "PRIVACY_VIOLATION",
    "THREAT",
    "OTHER",
  ],
  SERVER: [
    "ILLEGAL_ACTIVITY",
    "HATE_SPEECH",
    "SEXUAL_CONTENT",
    "SCAM",
    "INAPPROPRIATE_CONTENT",
    "OTHER",
  ],
};

const request = createApi(async (path, init) => {
  const response = await sessionFetch(path, init);
  if (response.ok && response.status !== 201)
    throw new ApiError("INVALID_RESPONSE", response.status);
  return response;
});
const receipt = z.object({
  report_id: z.string().regex(/^\S+$/),
  created_at: z.iso.datetime(),
});

// 메시지 원문이나 표시 이름은 보내지 않는다. 음성 발언자의 회원 번호는 서버가 참여 기록에서 찾는다.
function destination(target: ReportTarget) {
  switch (target.kind) {
    case "VOICE":
      return {
        target_type: "USER",
        target_participant_id: target.participantId,
        context_type: target.serverVoice ? "SERVER_VOICE" : "PARTY_VOICE",
        context_room_id: target.roomId,
      };
    case "USER":
      return {
        target_type: "USER",
        target_id: target.id,
        context_type: target.channelId
          ? target.direct
            ? "DM"
            : "SERVER_CHAT"
          : "PROFILE",
        context_channel_id: target.channelId,
      };
    default:
      return { target_type: target.kind, target_id: target.id };
  }
}

export async function submitReport(
  target: ReportTarget,
  reasons: Reason[],
  description: string,
  reporter: string,
  signal: AbortSignal,
) {
  // 다른 탭의 로그인 변경이 아직 이 탭에 반영되지 않았으면 앞 회원의 내용을 제출하지 않는다.
  const me = await fetchMe();
  signal.throwIfAborted();
  if (me.userId !== reporter || currentMember()?.userId !== reporter)
    throw new ApiError("ACCOUNT_UNAVAILABLE", 0);
  await request("R116", receipt, {
    signal,
    body: {
      expected_user_id: reporter,
      ...destination(target),
      ...(reasons.length === 1
        ? { reason_code: reasons[0] }
        : { reason_codes: reasons }),
      description: description || undefined,
    },
  });
}

export function reportError(error: unknown, target: ReportTarget) {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 403:
        return "이 대상을 신고할 권한이 없어요.";
      case 404:
        return target.kind === "VOICE"
          ? "함께 통화한 회원만 신고할 수 있어요. 게스트이거나 참여 기록이 없는 경우에는 신고할 수 없어요."
          : "대상이 삭제됐거나 접근할 수 없어요.";
      case 409:
        if (error.code === "REPORT_DUPLICATE")
          return target.kind === "MESSAGE"
            ? "이미 신고한 메시지예요."
            : "최근 10분 안에 신고한 사유가 포함돼 있어요. 겹치는 사유를 빼고 다시 시도해 주세요.";
        break;
      case 422:
        return "신고 대상과 사유, 상세 설명을 확인해 주세요.";
      case 429:
        return "신고 횟수 한도에 도달했어요. 잠시 후 다시 시도해 주세요.";
    }
    if (error.code === "INVALID_RESPONSE")
      return "서버 응답을 확인할 수 없어 접수 여부를 알 수 없어요. 잠시 후 다시 시도해 주세요.";
  }
  return "접수 여부를 확인할 수 없어요. 연결을 확인하고 다시 시도해 주세요.";
}
