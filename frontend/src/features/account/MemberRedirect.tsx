import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { clearReturnPath, readReturnPath } from "./returnPath";

/** 이미 회원이면 로그인 전에 보던 초대나 홈으로 보낸다. */
export function MemberRedirect() {
  const navigate = useNavigate();
  const { state } = useLocation();
  // 저장한 경로는 한 번만 쓰지만 효과가 다시 실행돼도 같은 곳으로 가야 한다.
  const [path] = useState(readReturnPath);
  useEffect(() => {
    clearReturnPath();
    // 방에서 나온 이유나 초대 오류는 홈에서도 보여 준다.
    void navigate(path ?? "/screens/home", {
      replace: true,
      state: path ? null : state,
    });
  }, [navigate, path, state]);
  return null;
}
