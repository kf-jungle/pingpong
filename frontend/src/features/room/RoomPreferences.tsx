import { useDisplay } from "../../shared/display/language";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { roomTermsKey, listRoomTerms } from "../glossary/roomTerms";
import type { RoomSession } from "./roomApi";
import { useRoomSession } from "./roomSession";

export function RoomTermsStatus({
  session,
  open,
  editing,
}: {
  session: RoomSession;
  open: () => void;
  editing: boolean;
}) {
  const { t } = useDisplay();
  const client = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: roomTermsKey(session.roomId),
    queryFn: ({ signal }) => listRoomTerms(session, signal),
    networkMode: "always",
    retry: false,
  });
  useEffect(() => {
    const queryKey = roomTermsKey(session.roomId);
    return useRoomSession.subscribe((s, p) => {
      if (
        s.roomId !== session.roomId ||
        s.leaving ||
        s.authErrorCode ||
        s.glossaryChanges <= p.glossaryChanges
      )
        return;
      const query = client.getQueryState(queryKey);
      // 첫 응답 전에는 편집 창의 invalidateQueries도 기존 요청을 재사용한다.
      // 변경 알림보다 먼저 시작된 요청을 취소해 두 화면이 새 요청을 공유하게 한다.
      if (query?.fetchStatus === "fetching" && query.data === undefined)
        void client.cancelQueries({ queryKey, exact: true });
      else if (editing) return;
      void refetch();
    });
  }, [client, editing, session.roomId, refetch]);
  const status = isError
    ? "확인 불가"
    : !data
      ? "확인 중"
      : data.length
        ? "추가 용어 " + data.length + "개 적용"
        : "추가 용어 없음";
  return (
    <button
      type="button"
      aria-label={t("용어집")}
      aria-description={t(status)}
      className="cr-glossary-status"
      title={
        t("방 용어집 ·") + " " + t(status) + " " + t("(게임 기본 용어 제외)")
      }
      onClick={open}
    >
      <BookOpen size={17} aria-hidden="true" />
      <span>{t(status)}</span>
    </button>
  );
}
