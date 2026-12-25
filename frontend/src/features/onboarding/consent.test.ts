import defaultVoice from "../../../../contracts/room.invite.default-voice.request.json";
import { afterEach, expect, test, vi } from "vitest";
import { emptyConsent, prepareEntry, missingConsent } from "./consent";
import { joinBody, updateConsents } from "./consentApi";
import { microphoneError } from "./useMicrophone";

const accepted = { ...emptyConsent, aiProcessing: true };
const profile = {
  termsAccepted: true,
  nickname: "  손님  ",
  speakLang: "ko",
  listenLang: "en",
  micStatus: "granted",
  consent: accepted,
} as const;

afterEach(() => vi.unstubAllGlobals());

test("선택 동의로 음성 사용 및 AI 통역 처리 동의를 대신할 수 없다", () => {
  const consent = { ...emptyConsent, voiceEnrollment: true, transcript: true };
  expect(missingConsent(consent).map(([key]) => key)).toEqual(["aiProcessing"]);
  expect(prepareEntry({ ...profile, consent })).toBeNull();
  expect(prepareEntry({ ...profile, termsAccepted: false })).toBeNull();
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
test("마이크 권한을 확인한 경우에만 입장 정보를 만든다", () => {
  for (const micStatus of [
    "idle",
    "denied",
    "unavailable",
    "busy",
    "unsupported",
  ] as const)
    expect(prepareEntry({ ...profile, micStatus })).toBeNull();
  expect(() =>
    joinBody({ ...prepareEntry(profile)!, consent: emptyConsent }),
  ).toThrow();
});
test("입장 후 변경은 방 토큰과 세 항목을 보내고 응답 형식을 검증한다", async () => {
  const session = { roomId: "room", roomToken: "test" };
  const consent = { ...accepted, voiceEnrollment: true };
  const body = {
    ai_processing: true,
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
