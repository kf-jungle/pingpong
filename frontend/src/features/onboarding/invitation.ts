import { z } from "zod";
import { ApiError, createApi } from "../../shared/api/client";
import { read, update } from "../../app/store";
import type { ScreenId } from "../../app/screens";

// 시안의 서버 코드와 API 초안의 일회성 파티 코드에 서로 다른 입장 동선을 쓴다.
export const invitePreview = z
  .object({
    room_id: z.number(),
    room_name: z.string(),
    member_count: z.number(),
    capacity: z.number(),
  })
  .transform((v) => ({
    roomId: v.room_id,
    roomName: v.room_name,
    memberCount: v.member_count,
    capacity: v.capacity,
  }));
const preview = createApi(async (path) => {
  const code = path.split("/").pop() ?? "";
  const room = read().rooms.find((r) => r.id === 5);
  if (!room || (code !== "012345" && code !== "demo-party-invite")) {
    return Response.json({ code: "INVITE_EXPIRED" }, { status: 404 });
  }
  return Response.json({
    room_id: room.id,
    room_name: room.name,
    member_count: room.members.length,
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
    const info = await preview("R025", invitePreview, { params: { code } });
    update({ preview: info.roomId, guest: true, checked: false });
    go("code-ok");
  } catch (e) {
    if (
      e instanceof ApiError &&
      ["INVITE_EXPIRED", "MISSING_PARAMETER"].includes(e.code)
    ) {
      go("code-error");
      return;
    }
    throw e;
  }
}
