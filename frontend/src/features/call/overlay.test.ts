import { test, expect } from "vitest";
import { roomParticipantSchema } from "../room/roomSchemas";
import {
  receiveSpeech,
  captionBuffer,
  captionLines,
  speakerLines,
} from "./overlay";
import final from "../../../../contracts/examples/speech.final.json";
const bytes = new TextEncoder().encode(JSON.stringify(final));
test("다른 채널과 일반 참여자가 보낸 자막을 무시한다", () => {
  expect(receiveSpeech(bytes, { isAgent: false }, "speech.v1")).toBeUndefined();
  expect(receiveSpeech(bytes, { isAgent: true }, "private")).toBeUndefined();
  expect(receiveSpeech(bytes, undefined, "speech.v1")).toBeUndefined();
  expect(
    receiveSpeech(new Uint8Array([255]), { isAgent: true }, "speech.v1"),
  ).toBeUndefined();
});
test("최근 세 줄만 남기고 만료와 재접속 시 지운다", () => {
  const buffer = captionBuffer();
  const frame = receiveSpeech(bytes, { isAgent: true }, "speech.v1")!;
  for (let i = 0; i < 4; i++)
    buffer.add({ ...frame, utteranceId: String(i) }, i);
  expect(buffer.read(4).map((r) => r.utteranceId)).toEqual(["1", "2", "3"]);
  expect(buffer.read(4502)).toHaveLength(1);
  buffer.clear();
  expect(buffer.read(4502)).toHaveLength(0);
});

test("v1 계약 외에 개인 명령 표시가 섞인 패킷은 자막으로 전달하지 않는다", () => {
  const data = new TextEncoder().encode(
    JSON.stringify({ ...final, private: true }),
  );
  expect(receiveSpeech(data, { isAgent: true }, "speech.v1")).toBeUndefined();
});

test("같은 닉네임이라도 발화자의 참여자 ID로 사진을 연결하고 퇴장한 사람은 제외한다", () => {
  const user = {
    participant_id: "p1",
    number: 1,
    nickname: "민수",
    speak_lang: "ko",
  };
  const avatar_url = "https://ping-pong.tech/avatar.png";
  const people = [
    roomParticipantSchema.parse(user),
    roomParticipantSchema.parse({ ...user, participant_id: "p2", avatar_url }),
  ];
  const rows = ["p1", "p2", "p3"].map((participantId) => ({
    participantId,
    utteranceId: "1",
    source: "hello",
    translation: "안녕",
    final: true,
  }));
  expect(speakerLines(["p2", "p3"], people)).toEqual([
    ["민수", "", "", avatar_url, "p2"],
  ]);
  expect(captionLines(rows, people)).toEqual([
    ["민수", "hello", "안녕", "", "p1"],
    ["민수", "hello", "안녕", avatar_url, "p2"],
  ]);
});
