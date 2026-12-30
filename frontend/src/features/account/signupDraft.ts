import { create } from "zustand";
import { savedLanguages } from "../room/savedLanguages";

/** 가입 단계를 오가는 동안만 쓴다. 새로고침하면 닉네임부터 다시 입력한다. */
export const useSignup = create(() => ({
  nickname: "",
  ...savedLanguages(),
}));
