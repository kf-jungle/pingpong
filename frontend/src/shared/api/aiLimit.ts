import { ApiError } from "./client";

/** 하루에 쓸 수 있는 AI 횟수를 다 썼다. 다시 시도해도 소용없으므로 다른 실패와 나눠 안내한다. */
export const aiLimitReached = (error: unknown) =>
  error instanceof ApiError && error.code === "AI_LIMIT_REACHED";
export const aiLimitNotice = "오늘 쓸 수 있는 AI 횟수를 다 썼어요.";
