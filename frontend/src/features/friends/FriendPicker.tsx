import { useDisplay } from "../../shared/display/language";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { noteLoginRequired, useMember } from "../account/account";
import { RoomAvatar } from "../room/RoomAvatar";
import { listFriends, type Friend } from "./friendApi";

/** 친구를 여러 명 고른다. 고르는 사이 친구 관계가 끊긴 사람은 결과에서 빠진다. */
export function FriendPicker({
  exclude = [],
  limit,
  disabled,
  children,
}: {
  exclude?: string[];
  limit: number;
  disabled: boolean;
  children: (chosen: Friend[]) => ReactNode;
}) {
  const { t } = useDisplay();
  const userId = useMember()?.userId;
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const friends = useQuery({
    queryKey: ["friends", userId, false],
    queryFn: ({ signal }) =>
      listFriends(signal).catch((error: unknown) => {
        noteLoginRequired(error);
        throw error;
      }),
    enabled: !!userId,
    gcTime: 0,
    retry: false,
  });
  const available = friends.data?.items.filter(
    (person) => !exclude.includes(person.userId),
  );
  const chosen =
    available?.filter((person) => picked.includes(person.userId)) ?? [];
  const filter = search.trim().toLowerCase();
  const shown = available?.filter((person) =>
    (person.nickname + "#" + person.tag).toLowerCase().includes(filter),
  );
  return (
    <>
      <div className="friend-picker">
        <div className="friend-picker-head">
          <input
            type="search"
            className="rev-input"
            aria-label={t("친구 검색")}
            placeholder={t("닉네임 또는 식별번호 검색")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            // 검색하다 누른 Enter로 그룹을 만들거나 추가하지 않는다.
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          <span role="status">
            {chosen.length}/{limit}
            {t("명")}
          </span>
        </div>
        {friends.isPending && <p>{t("친구 목록을 불러오고 있어요.")}</p>}
        {friends.isError && (
          <p role="alert">
            {t("친구 목록을 불러오지 못했어요.")}{" "}
            <button
              type="button"
              className="btn"
              disabled={friends.isFetching}
              onClick={() => void friends.refetch()}
            >
              {t("다시 시도")}
            </button>
          </p>
        )}
        {shown && !shown.length && (
          <p>
            {filter ? (
              t("검색 결과가 없어요.")
            ) : (
              <>
                {t("그룹에 추가할 친구가 없어요.")}{" "}
                <Link to="/screens/friend-requests">
                  {t("친구 요청 보내기")}
                </Link>
              </>
            )}
          </p>
        )}
        <ul>
          {shown?.map((person) => {
            const checked = picked.includes(person.userId);
            return (
              <li key={person.userId}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled || (!checked && chosen.length >= limit)}
                    onChange={() =>
                      setPicked(
                        checked
                          ? picked.filter((id) => id !== person.userId)
                          : [...picked, person.userId],
                      )
                    }
                  />
                  <RoomAvatar nickname={person.nickname} />
                  <span>
                    {person.nickname} #{person.tag}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
      {children(chosen)}
    </>
  );
}
