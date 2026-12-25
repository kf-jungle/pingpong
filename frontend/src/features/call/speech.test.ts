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
