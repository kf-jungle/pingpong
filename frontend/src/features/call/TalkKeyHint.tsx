import { Mic } from "lucide-react";
import { useAudio } from "./audioSettings";
import { talkKeyLabel, useTalkKey } from "./pushToTalk";

/** 마이크가 켜져 있어도 키를 눌러야 전송된다는 것과 지금 전송 중인지를 알린다. */
export function TalkKeyHint({ micOn }: { micOn: boolean }) {
  const { transmit, talkKey } = useAudio();
  const pressed = useTalkKey((s) => s.pressed);
  if (!micOn || transmit !== "press") return null;
  return (
    <small className="cr-talk-key" data-pressed={pressed}>
      <Mic size={14} aria-hidden="true" />
      {pressed ? "전송 중" : `${talkKeyLabel(talkKey)} 키를 누르는 동안 말해요`}
    </small>
  );
}
