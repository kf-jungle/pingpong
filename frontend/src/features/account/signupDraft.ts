import { create } from "zustand";
import { savedLanguages } from "../room/savedLanguages";

/** 가입 단계를 오가는 동안만 쓴다. 새로고침하면 닉네임부터 다시 입력한다. */
export const useSignup = create(() => ({
  /** 화면에 보여 준 Google 계정의 가입 ID. 가입할 때 다시 조회하면 다른 탭에서 바뀐 계정으로 가입될 수 있다. */
  signupId: "",
  nickname: "",
  ...savedLanguages(),
}));
