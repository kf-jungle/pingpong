import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { notify, read, update } from "../../app/store";
import type { ScreenId } from "../../app/screens";

// 시안의 서버 코드와 API 초안의 일회성 파티 코드에 서로 다른 입장 동선을 쓴다.
const demoRoomId = 5;
export function isPartyInvite(code: string) {
  return code === "012345" || code === "demo-party-invite";
}
export const invitePreview = z.object({
  name: z.string(),
  game: z.string(),
  map: z.string().nullable(),
  participants: z.number().int().nonnegative(),
  capacity: z.number().int().positive(),
  langs: z.array(z.string()),
});
const preview = createApi(async (path) => {
  const code = path.split("/").pop() ?? "";
  const room = read().rooms.find((r) => r.id === demoRoomId);
  if (!room || !isPartyInvite(code)) {
    return Response.json({ code: "INVITE_NOT_FOUND" }, { status: 404 });
  }
  return Response.json({
    game: "pubg",
    map: "erangel",
    langs: ["ko", "en"],
    name: room.name,
    participants: room.members.length,
    capacity: room.capacity,
  });
});
export async function checkInvite(go: (id: ScreenId) => void) {
  const { code, inviteActive, inviteCode, inviteUntil } = read();
  if (
    code === "7K2M9Q" ||
    (inviteActive &&
      code === inviteCode.replace("-", "") &&
      (!inviteUntil || inviteUntil > Date.now()))
  ) {
    go("code-ok");
    return;
  }
  try {
    await preview("R025", invitePreview, { params: { code } });
    update({ preview: demoRoomId });
    go("code-ok");
  } catch (e) {
    if (e instanceof ApiError && e.code === "TOO_MANY_REQUESTS") {
      notify("초대 코드를 너무 자주 조회했어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (
      e instanceof ApiError &&
      ["INVITE_NOT_FOUND", "INVITE_EXPIRED", "MISSING_PARAMETER"].includes(
        e.code,
      )
    ) {
      go("code-error");
      return;
    }
    throw e;
  }
}
