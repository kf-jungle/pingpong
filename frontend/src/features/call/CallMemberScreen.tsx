import { Agent } from "../agent/Agent";
import { MemberMenu } from "../call/Controls";
import { VoiceRoomLayout } from "../../shared/layouts";
export function CallMemberScreen() {
  return (
    <>
      <VoiceRoomLayout />
      <MemberMenu />
      <Agent />
    </>
  );
}
