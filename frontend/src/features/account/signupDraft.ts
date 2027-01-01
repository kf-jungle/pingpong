import { create } from "zustand";
import { savedLanguages } from "../room/savedLanguages";

/** 가입 단계를 오가는 동안만 쓴다. 새로고침하면 닉네임부터 다시 입력한다. */
export const useSignup = create(() => ({
  /** 화면에 보여 준 계정의 가입 ID. 가입할 때 다시 조회하면 다른 탭에서 바뀐 계정으로 가입될 수 있다. */
  signupId: "",
  /** 로그인, 가입, 비밀번호 찾기를 오갈 때 다시 입력하지 않게 한다. */
  email: "",
  /** 이메일로 가입할 때만 쓴다. 브라우저 저장소에는 남기지 않는다. */
  password: "",
  passwordRequired: false,
  nickname: "",
  ...savedLanguages(),
}));

/** 비밀번호는 가입을 마치거나 그만두면 바로 지운다. */
export function forgetSignupPassword() {
  useSignup.setState({ password: "" });
}

export function clearSignup() {
  useSignup.setState({ signupId: "", email: "", password: "", nickname: "" });
}
