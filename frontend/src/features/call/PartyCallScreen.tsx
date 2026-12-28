import { Agent } from "../agent/Agent";
import { VoiceRoomLayout } from "../../shared/layouts";
import { RoomStatusBanner } from "./RoomStatusBanner";
export function PartyCallScreen() {
  return (
    <>
      <RoomStatusBanner />
      <VoiceRoomLayout />
      <Agent />
    </>
  );
}
