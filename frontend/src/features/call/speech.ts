import { z } from "zod";
export const speechFrame = z
  .object({
    participant_id: z.string().min(1),
    utterance_id: z.string().min(1),
    stage: z.enum(["partial", "final", "translation"]),
    text: z.string().min(1),
  })
  .strict()
  .transform((v) => ({
    participantId: v.participant_id,
    utteranceId: v.utterance_id,
    stage: v.stage,
    text: v.text,
  }));
type Frame = z.infer<typeof speechFrame>;
export type Caption = {
  participantId: string;
  utteranceId: string;
  source: string;
  translation: string;
  final: boolean;
};
// 같은 발화의 늦은 중간 결과가 확정된 문장을 덮어쓰지 않게 한다.
export function applyFrame(rows: Caption[], frame: Frame): Caption[] {
  const { participantId, utteranceId, stage, text } = frame;
  const index = rows.findIndex(
    (r) => r.participantId === participantId && r.utteranceId === utteranceId,
  );
  const previous = rows[index] ?? {
    participantId,
    utteranceId,
    source: "",
    translation: "",
    final: false,
  };
  if (previous.final && stage === "partial") return rows;
  const next =
    stage === "translation"
      ? { ...previous, translation: text }
      : { ...previous, source: text, final: stage === "final" };
  return index === -1
    ? [...rows, next]
    : rows.map((row, i) => (i === index ? next : row));
}
