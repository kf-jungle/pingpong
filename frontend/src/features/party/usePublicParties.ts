import { useEffect, useId } from "react";
import { useLocation, useNavigate } from "react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { noteLoginRequired, useMember } from "../account/account";
import { openPartyEntry } from "./partyNavigation";
import { ApiError } from "../../shared/api/client";
import { searchPublicParties } from "../room/roomApi";

export function usePublicParties(
  game = "",
  lang = "",
  surface: "home" | "board" = "home",
) {
  const board = surface === "board";
  const { key } = useLocation();
  const navigate = useNavigate();
  const member = useMember();
  // 계정 전환이나 입장 화면에서 돌아온 뒤에는 이전 세션의 링크를 재사용하지 않는다.
  const view = useId();
  const query = useInfiniteQuery({
    queryKey: ["public-parties", member?.userId, view, game, lang, surface],
    queryFn: ({ pageParam, signal }) =>
      searchPublicParties(game, lang, pageParam, signal, board),
    // 모집 화면을 닫으면 구독을 해제한다. 백그라운드에서는 다른 방 명단을 조회하지 않는다.
    refetchInterval: board ? 5000 : false,
    refetchIntervalInBackground: false,
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextBefore,
    networkMode: "always",
    gcTime: 0,
    retry: false,
  });
  function join(code: string) {
    openPartyEntry(navigate, {
      code,
      originKey: key,
      partySearch: { game, lang },
    });
  }
  const login =
    query.error instanceof ApiError && query.error.code === "LOGIN_REQUIRED";
  useEffect(() => {
    if (login) noteLoginRequired(query.error);
  }, [login, query.error]);
  return { query, join, login };
}
