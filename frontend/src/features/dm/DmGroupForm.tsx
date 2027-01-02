import { useDisplay } from "../../shared/display/language";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { FriendPicker } from "../friends/FriendPicker";
import type { Friend } from "../friends/friendApi";
import { entryOutcomeUnknown } from "../room/roomApi";
import { dmError, dmPath, maxDmMembers, maxDmName, openDm } from "./dmApi";
import { refreshDms } from "./useDms";
import "./dm.css";

export function DmGroupForm({ userId }: { userId: string }) {
  const { t } = useDisplay();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [name, setName] = useState("");
  // isPending은 다음 렌더링에야 바뀐다. 그 전에 두 번 누르면 그룹이 두 개 생긴다.
  const sent = useRef(false);
  const create = useMutation({
    mutationFn: (friends: Friend[]) =>
      openDm(
        friends.map((friend) => friend.userId),
        name.trim() || undefined,
      ),
    retry: false,
    networkMode: "always",
    onError: (error) => {
      sent.current = false;
      if (entryOutcomeUnknown(error)) void refreshDms(client, userId);
    },
  });
  const unknown = create.isError && entryOutcomeUnknown(create.error);
  return (
    <div className="pg-s web-content dm-group">
      <label className="fld">
        {t("그룹 이름 (선택)")}
        <input
          type="text"
          className="rev-input"
          autoComplete="off"
          maxLength={maxDmName}
          placeholder={t("비우면 참여자 이름으로 보여요")}
          disabled={create.isPending}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <FriendPicker limit={maxDmMembers - 1} disabled={create.isPending}>
        {(chosen) => (
          <>
            <p className="mut">
              {chosen.length === 1
                ? t("한 명과는 친구 목록에서 대화를 시작해 주세요.")
                : t("친구를 2명부터 고를 수 있어요.")}
            </p>
            {create.isError && (
              <p role="alert">
                {unknown ? (
                  <>
                    {t("만들어졌을 수 있어요. 목록을 확인해 주세요.")}{" "}
                    <Link to="/screens/dm">{t("모든 대화")}</Link>
                  </>
                ) : (
                  t(
                    dmError(create.error, {
                      CANNOT_MESSAGE:
                        "함께 대화할 수 없는 사람이 있어요. 선택을 확인해 주세요.",
                      INVALID_REQUEST: "그룹 이름과 고른 친구를 확인해 주세요.",
                    }),
                  )
                )}
              </p>
            )}
            <button
              type="button"
              className="btn pri"
              disabled={create.isPending || chosen.length < 2}
              onClick={() => {
                if (sent.current) return;
                sent.current = true;
                create.mutate(chosen, {
                  onSuccess: (dm) => void navigate(dmPath(dm.channelId)),
                });
              }}
            >
              {create.isPending ? t("만드는 중…") : t("그룹 만들기")}
            </button>
          </>
        )}
      </FriendPicker>
    </div>
  );
}
