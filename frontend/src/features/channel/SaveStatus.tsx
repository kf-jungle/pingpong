import { useDisplay } from "../../shared/display/language";
import { Retry } from "./Retry";

/** 서버 설정과 가입 안내의 저장 단추 아래에 보이는 결과. */
export function SaveStatus<T extends object>({
  save,
  saved,
  outdated,
  refetch,
  describe,
}: {
  save: {
    isPending: boolean;
    isSuccess: boolean;
    error: unknown;
    variables?: Partial<T>;
  };
  /** 서버에서 마지막으로 받은 값. */
  saved: T;
  /** 마지막으로 다시 받기에 실패해 지금 값을 모른다. */
  outdated: boolean;
  refetch: () => void;
  describe: (error: unknown) => string;
}) {
  const { t } = useDisplay();
  // 저장이 끝나기 전에 다시 받으면 저장 전 값으로 잠금이 풀린다.
  if (save.isPending) return null;
  if (outdated)
    return (
      <Retry
        text={t(
          "지금 설정을 확인하지 못했어요. 바꾼 값이 이미 저장됐을 수도 있으니 다시 불러와 주세요.",
        )}
        retry={refetch}
      />
    );
  const missed = Object.entries(save.variables ?? {}).some(
    ([key, value]) => value !== undefined && value !== saved[key as keyof T],
  );
  if (save.error && missed) return <p role="alert">{describe(save.error)}</p>;
  // 응답이 끊겼어도 다시 받은 값이 보낸 값과 같으면 저장된 것이다.
  return save.isSuccess || save.error ? (
    <p role="status">{t("저장했어요.")}</p>
  ) : null;
}
