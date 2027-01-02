import { create } from "zustand";

const key = "pingpong.command-result-aloud.v1";

function saved() {
  try {
    return localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}

/** 음성 명령이 끝났을 때 결과를 소리로 들을지. 기기마다 정하며, 되묻는 질문과 실패는 늘 들려준다. */
export const useReadAloud = create(() => ({ readAloud: saved() }));

export function setReadAloud(readAloud: boolean) {
  useReadAloud.setState({ readAloud });
  try {
    localStorage.setItem(key, readAloud ? "on" : "off");
  } catch {
    // 저장할 수 없는 기기에서는 이번 접속에만 적용한다.
  }
}
