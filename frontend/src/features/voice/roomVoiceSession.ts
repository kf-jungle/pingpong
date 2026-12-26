import { z } from "zod";
import { useDemo } from "../../app/store";

const sessionSchema = z.object({
  roomId: z.string().min(1),
  roomToken: z.string().min(1),
});
export const entrySchema = z.object({
  session: sessionSchema,
  consent: z.object({
    voiceEnrollment: z.boolean(),
    aiProcessing: z.boolean(),
    transcript: z.boolean(),
  }),
});

export type Entry = z.infer<typeof entrySchema>;
// 방 세션의 수명 동안에만 이 참여자에게 연결된 샘플을 기억한다.
const bound = new WeakMap<object, string | null>();

function activeEntry() {
  const state = useDemo.getState();
  if (!("roomEntry" in state)) return;
  const value = state.roomEntry;
  if (
    !value ||
    typeof value !== "object" ||
    !("session" in value) ||
    !value.session ||
    typeof value.session !== "object"
  )
    return;
  const entry = entrySchema.safeParse(value);
  if (entry.success)
    return { raw: value, session: value.session, data: entry.data };
}

export function syncConsent(
  roomToken: string,
  current: { id: string | null; voiceConsent: boolean },
) {
  const entry = activeEntry();
  if (!entry || entry.data.session.roomToken !== roomToken) return;
  bound.set(entry.session, current.id);
  if (entry.data.consent.voiceEnrollment === current.voiceConsent) return;
  useDemo.setState((s) => {
    if (
      !("roomEntry" in s) ||
      s.roomEntry !== entry.raw ||
      !s.roomEntry ||
      typeof s.roomEntry !== "object"
    )
      return s;
    return {
      ...s,
      roomEntry: {
        ...s.roomEntry,
        consent: {
          ...entry.data.consent,
          voiceEnrollment: current.voiceConsent,
        },
      },
    };
  });
}

export function clearBoundConsent(id: string) {
  const entry = activeEntry();
  if (entry && bound.get(entry.session) === id)
    syncConsent(entry.data.session.roomToken, {
      id: null,
      voiceConsent: false,
    });
}
