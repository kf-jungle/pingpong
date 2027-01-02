import { useState } from "react";

/**
 * 설정 화면에서 고친 값만 담는다. 저장할 때 다른 창에서 바꾼 값을 되돌리지 않는다.
 *
 * 서버 값과 같아진 것은 바로 잊는다. 남겨 두면 다른 창에서 비공개로 바꾼 서버를 이 창에서
 * 저장할 때 다시 공개한다. `forget`에 적은 것은 서버 값과 달라도 잊는다.
 */
export function useEdits<T extends object>(
  saved: T,
  forget: readonly (keyof T)[] = [],
) {
  const [edit, setEdit] = useState<Partial<T>>({});
  const pending = Object.entries(edit).filter(
    ([key, value]) =>
      value !== saved[key as keyof T] && !forget.includes(key as keyof T),
  );
  if (pending.length < Object.keys(edit).length)
    setEdit(Object.fromEntries(pending) as Partial<T>);
  return [edit, setEdit] as const;
}
