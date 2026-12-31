import { roomEntryNotice } from "../onboarding/roomEntryNotice";

// 서버는 이 버전의 동의만 받는다. 문구를 바꾸면 서버의 버전도 함께 올린다.
export const accountNotice = {
  version: "account-v2",
  terms: [
    "Google 계정의 이메일은 로그인과 계정 구분에 사용합니다. 닉네임과 말할 언어·들을 언어는 방 참여자 표시와 통역 설정에 사용합니다.",
    "다른 사람을 사칭하거나 대화를 무단 녹음·공유하지 마세요. 약관에 동의하지 않으면 회원으로 가입할 수 없지만 게스트로는 이용할 수 있습니다.",
  ],
  ai: [
    roomEntryNotice.speech,
    roomEntryNotice.translation,
    roomEntryNotice.additional_transfer,
    roomEntryNotice.ai_text,
    "이 동의는 계정에 저장되어 방에 들어갈 때마다 다시 묻지 않습니다. 개인정보 설정에서 언제든 끌 수 있고, 끄면 다시 동의할 때까지 방에 들어갈 수 없습니다.",
  ],
};
