const min = 10;
const max = 64;
export const passwordHint = `${min}~${max}자로 정해 주세요. 숫자나 기호를 꼭 넣지 않아도 돼요.`;

/** 길이만 먼저 알린다. 흔한 비밀번호인지는 서버가 확인한다. */
export function passwordError(password: string) {
  // 서버처럼 이모지도 한 글자로 센다.
  const length = [...password].length;
  return length < min || length > max
    ? `비밀번호를 ${min}자 이상 ${max}자 이하로 입력해 주세요.`
    : "";
}

/** 오타만 미리 거른다. 정확한 형식은 서버가 확인한다. */
export function emailError(email: string) {
  return /^\S+@\S+$/.test(email) ? "" : "이메일 주소를 확인해 주세요.";
}
