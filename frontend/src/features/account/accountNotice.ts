import { roomEntryNotice } from "../onboarding/roomEntryNotice";

const conduct =
  "다른 사람을 사칭하거나 대화를 무단 녹음·공유하지 마세요. 약관에 동의하지 않으면 회원으로 가입할 수 없지만 게스트로는 이용할 수 있습니다.";

const chat_translation =
  "채팅이나 개인·그룹 메시지에 쓴 글은 다른 언어를 쓰는 사람이 열면 번역하기 위해 OpenAI로 보낼 수 있습니다. 앞뒤에 오간 글도 뜻을 파악하는 데 참고하도록 함께 보낼 수 있습니다. 작성자의 닉네임, 멘션, 초대 링크는 빼고 보내며, 번역문은 원문을 고치거나 지우면 삭제합니다.";

// 서버는 이 버전의 동의만 받는다. 문구를 바꾸면 서버의 버전도 함께 올린다.
export const accountNotice = {
  chat_translation,
  version: "account-v7",
  terms: [
    "Google 계정의 이메일은 로그인과 계정 구분에 사용합니다. 닉네임과 말할 언어·들을 언어는 방 참여자 표시와 통역 설정에 사용합니다.",
    conduct,
  ],
  ai: [
    roomEntryNotice.speech,
    roomEntryNotice.translation,
    roomEntryNotice.additional_transfer,
    roomEntryNotice.ai_text,
    roomEntryNotice.call_text,
    roomEntryNotice.voice_command,
    chat_translation,
    "이 동의는 계정에 저장되어 방에 들어갈 때마다 다시 묻지 않습니다. 개인정보 설정에서 언제든 끌 수 있고, 끄면 다시 동의할 때까지 방에 들어갈 수 없습니다.",
  ],
};

/** 이메일로 가입하면 메일 발송과 비밀번호 보관을 함께 알린다. */
export const emailAccountNotice = {
  ...accountNotice,
  version: "account-email-v6",
  terms: [
    "가입한 이메일은 로그인과 계정 구분, 인증번호와 비밀번호 변경 안내 메일에 사용합니다. 닉네임과 말할 언어·들을 언어는 방 참여자 표시와 통역 설정에 사용합니다. 비밀번호는 원래 값을 알 수 없는 형태로 저장합니다.",
    conduct,
  ],
};
