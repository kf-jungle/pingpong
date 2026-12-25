export const languages = {
  ko: "한국어",
  en: "영어",
  ja: "일본어",
  zh: "중국어",
};
export type Language = keyof typeof languages;
export const emptyConsent = {
  aiProcessing: false,
  voiceUse: false,
  voiceEnrollment: false,
  transcript: false,
};
export type Consent = typeof emptyConsent;
export type MicStatus =
  | "idle"
  | "granted"
  | "denied"
  | "unavailable"
  | "busy"
  | "unsupported"
  | "listenOnly";

export const consentOptions = [
  [
    "aiProcessing",
    "AI 음성 처리",
    "내 말을 글로 바꾸고 상대방의 언어로 번역해요.",
    true,
  ],
  [
    "voiceUse",
    "목소리 사용",
    "내 음성을 통화에 사용하고 번역문을 합성 음성으로 전달해요.",
    true,
  ],
  [
    "voiceEnrollment",
    "내 목소리 등록 및 복제",
    "선택하지 않으면 기본 합성 음성을 사용해요.",
    false,
  ],
  [
    "transcript",
    "대화 기록 저장",
    "참여자 전원이 동의한 경우에만 기록해요.",
    false,
  ],
] as const;
export function missingConsent(consent: Consent) {
  return consentOptions.filter(
    ([key, , , required]) => required && !consent[key],
  );
}

export type GuestDecision = {
  receiptId?: string;
  termsAccepted: boolean;
  consent: Consent;
  micStatus: MicStatus;
};
type Entry = GuestDecision & {
  nickname: string;
  speakLang: Language;
  listenLang: Language;
};
export function prepareEntry(s: Entry) {
  if (
    !s.nickname.trim() ||
    !s.termsAccepted ||
    (s.micStatus !== "listenOnly" && missingConsent(s.consent).length) ||
    (s.micStatus !== "granted" && s.micStatus !== "listenOnly")
  )
    return null;
  return {
    receiptId: s.receiptId,
    termsAccepted: s.termsAccepted,
    nickname: s.nickname.trim(),
    speakLang: s.speakLang,
    listenLang: s.listenLang,
    consent: s.micStatus === "listenOnly" ? emptyConsent : s.consent,
    listenOnly: s.micStatus === "listenOnly",
  };
}

export type RoomEntry = NonNullable<ReturnType<typeof prepareEntry>> & {
  session?: { roomId: string; roomToken: string };
};
