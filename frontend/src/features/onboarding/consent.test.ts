import listener from "../../../../contracts/room.invite.listen-only.request.json";
import defaultVoice from "../../../../contracts/room.invite.default-voice.request.json";
import { afterEach, expect, test, vi } from "vitest";
import { emptyConsent, prepareEntry, missingConsent } from "./consent";
import { joinBody, updateConsents } from "./consentApi";
import { microphoneError } from "./useMicrophone";

const accepted = { ...emptyConsent, aiProcessing: true, voiceUse: true };
const profile = {
  termsAccepted: true,
  nickname: "  손님  ",
  speakLang: "ko",
  listenLang: "en",
  micStatus: "granted",
  consent: accepted,
} as const;

afterEach(() => vi.unstubAllGlobals());

test("필수 동의 둘은 별개이며 선택 항목으로 대신할 수 없다", () => {
  expect(missingConsent(emptyConsent)).toHaveLength(2);
  for (const key of ["aiProcessing", "voiceUse"] as const) {
    const consent = {
      ...accepted,
      [key]: false,
      voiceEnrollment: true,
      transcript: true,
    };
    expect(missingConsent(consent).map(([field]) => field)).toEqual([key]);
    expect(prepareEntry({ ...profile, consent })).toBeNull();
  }
  expect(prepareEntry({ ...profile, termsAccepted: false })).toBeNull();
  expect(
    prepareEntry({ ...profile, micStatus: "listenOnly" })?.consent,
  ).toEqual(emptyConsent);
  expect(prepareEntry({ ...profile, micStatus: "denied" })).toBeNull();
  expect(
    prepareEntry({ ...profile, micStatus: "listenOnly" })?.listenOnly,
  ).toBe(true);
});
test("입장 언어 두 개를 유지하고 샘플 동의가 없으면 기존 샘플도 보내지 않는다", () => {
  const entry = prepareEntry(profile)!;
  expect(joinBody(entry, "old")).toEqual(defaultVoice);
  expect(
    joinBody(
      { ...entry, consent: { ...accepted, voiceEnrollment: true } },
      "vs",
    ),
  ).toHaveProperty("voice_sample_id", "vs");
});
test("듣기만 요청은 이전 동의와 샘플을 제거하고 모드를 명시한다", () => {
  const entry = prepareEntry({ ...profile, micStatus: "listenOnly" })!;
  expect(
    joinBody(
      { ...entry, consent: { ...accepted, voiceEnrollment: true } },
      "old",
    ),
  ).toEqual(listener);
  expect(() => joinBody({ ...entry, listenOnly: false })).toThrow();
});
test("입장 후 변경은 방 토큰과 네 항목을 보내고 응답 형식을 검증한다", async () => {
  const session = { roomId: "room", roomToken: "test" };
  const consent = { ...accepted, voiceEnrollment: true };
  const body = {
    ai_processing: true,
    voice_use: true,
    voice_sample: true,
    transcript: false,
  };
  const transport = vi
    .fn()
    .mockResolvedValueOnce(Response.json(body))
    .mockResolvedValueOnce(Response.json({ ...body, transcript: "false" }))
    .mockResolvedValueOnce(Response.json(defaultVoice.consents))
    .mockResolvedValueOnce(
      Response.json({ code: "CONSENT_REQUIRED" }, { status: 422 }),
    );
  vi.stubGlobal("fetch", transport);
  expect(await updateConsents(session, consent)).toEqual(consent);
  const [path, init] = transport.mock.calls[0];
  expect(path).toBe("/api/v1/rooms/room/participants/me/consents");
  expect(init.method).toBe("PUT");
  expect(init.headers.get("Authorization")).toBe("Bearer test");
  expect(JSON.parse(init.body)).toEqual(body);
  await expect(updateConsents(session, consent)).rejects.toMatchObject({
    code: "INVALID_RESPONSE",
  });
  await expect(updateConsents(session, accepted)).resolves.toEqual(accepted);
  await expect(
    updateConsents(session, { ...accepted, aiProcessing: false }),
  ).rejects.toMatchObject({
    code: "CONSENT_REQUIRED",
  });
  expect(JSON.parse(transport.mock.calls[2][1].body).voice_sample).toBe(false);
});
test("마이크 차단과 장치 미연결, 사용 중 오류를 구분한다", () => {
  expect(microphoneError(new DOMException("", "NotAllowedError"))).toBe(
    "denied",
  );
  expect(microphoneError(new DOMException("", "NotFoundError"))).toBe(
    "unavailable",
  );
  expect(microphoneError(new DOMException("", "NotReadableError"))).toBe(
    "busy",
  );
});
