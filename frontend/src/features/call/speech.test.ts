import { expect, test } from "vitest";
import partial from "../../../../contracts/examples/speech.partial.json";
import final from "../../../../contracts/examples/speech.final.json";
import translation from "../../../../contracts/examples/speech.translation.json";
import { applyFrame, speechFrame, type Caption } from "./speech";
test("같은 화자와 발화의 인식 중간 결과를 한 줄에서 갱신하고 늦은 결과를 무시한다", () => {
  const frames = [partial, final, translation, partial].map((v) =>
    speechFrame.parse(v),
  );
  const result = frames.reduce<Caption[]>(applyFrame, []);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({
    final: true,
    source: final.text,
    translation: translation.text,
  });
  expect(
    applyFrame(result, { ...frames[0], participantId: "other" }),
  ).toHaveLength(2);
});

test("번역이 먼저 도착해도 화자와 발화별로 원문과 번역을 유지한다", () => {
  const frames = [
    translation,
    { ...final, participant_id: "other" },
    { ...partial, utterance_id: "next" },
    final,
    translation,
  ].map((value) => speechFrame.parse(value));
  const rows = frames.reduce<Caption[]>(applyFrame, []);
  expect(rows).toMatchObject([
    {
      participantId: final.participant_id,
      source: final.text,
      translation: translation.text,
    },
    { participantId: "other", translation: "" },
    { utteranceId: "next", source: partial.text, translation: "" },
  ]);
});

test("자막에 필수 값이 없거나 알 수 없는 단계면 거부한다", () => {
  for (const field of ["participant_id", "utterance_id", "stage", "text"]) {
    for (const value of [undefined, ""]) {
      expect(speechFrame.safeParse({ ...final, [field]: value }).success).toBe(
        false,
      );
    }
  }
  expect(speechFrame.safeParse({ ...final, stage: "unknown" }).success).toBe(
    false,
  );
});
