import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FriendPicker } from "../friends/FriendPicker";
import { RoomAvatar } from "../room/RoomAvatar";
import { RoomDialog } from "../room/RoomDialog";
import {
  addDmMembers,
  dmError,
  maxDmMembers,
  maxDmName,
  renameDm,
  type Dm,
} from "./dmApi";
import { saveDm } from "./useDms";

type View = "people" | "rename" | "add";

/** 그룹의 참여자를 보고, 이름을 바꾸거나 친구를 추가한다. */
export function DmPeople({
  dm,
  userId,
  close,
}: {
  dm: Dm;
  userId: string;
  close: () => void;
}) {
  const [view, setView] = useState<View>("people");
  const back = () => setView("people");
  if (view === "rename")
    return <Rename dm={dm} userId={userId} close={close} back={back} />;
  if (view === "add")
    return <AddPeople dm={dm} userId={userId} close={close} back={back} />;
  const full = dm.members.length >= maxDmMembers;
  return (
    <RoomDialog title={`참여자 ${dm.members.length}명`} close={close}>
      <ul className="dm-people">
        {dm.members.map((person) => (
          <li key={person.userId}>
            <RoomAvatar nickname={person.nickname} />
            <span>
              {person.nickname} #{person.tag}
              {person.userId === userId && <small> 나</small>}
            </span>
          </li>
        ))}
      </ul>
      {full && <p>그룹에는 {maxDmMembers}명까지 참여할 수 있어요.</p>}
      <footer className="cr-actions">
        <button type="button" onClick={() => setView("rename")}>
          이름 바꾸기
        </button>
        <button
          type="button"
          className="cr-primary"
          disabled={full}
          onClick={() => setView("add")}
        >
          친구 추가
        </button>
      </footer>
    </RoomDialog>
  );
}

type Edit = { dm: Dm; userId: string; close: () => void; back: () => void };

function useEdit({ userId, back }: Edit) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: () => Promise<Dm>) => request(),
    retry: false,
    networkMode: "always",
    onSuccess: async (latest) => {
      await saveDm(client, userId, latest);
      back();
    },
  });
}

function Rename(props: Edit) {
  const { dm, close, back } = props;
  const [name, setName] = useState(dm.name ?? "");
  const save = useEdit(props);
  const value = name.trim() || null;
  return (
    <RoomDialog title="그룹 이름 바꾸기" close={close} pending={save.isPending}>
      <form
        className="dm-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!save.isPending) save.mutate(() => renameDm(dm.channelId, value));
        }}
      >
        <label>
          그룹 이름
          <input
            type="text"
            autoComplete="off"
            maxLength={maxDmName}
            placeholder="비우면 참여자 이름으로 보여요"
            disabled={save.isPending}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <p>바꾼 이름은 모든 참여자에게 보여요.</p>
        {save.isError && (
          <p role="alert">
            {dmError(save.error, {
              INVALID_REQUEST: "사용할 수 없는 이름이에요. 다시 입력해 주세요.",
            })}
          </p>
        )}
        <footer className="cr-actions">
          <button type="button" disabled={save.isPending} onClick={back}>
            취소
          </button>
          <button
            type="submit"
            className="cr-primary"
            disabled={save.isPending || value === dm.name}
          >
            {save.isPending
              ? "저장하는 중…"
              : save.isError
                ? "다시 시도"
                : "저장"}
          </button>
        </footer>
      </form>
    </RoomDialog>
  );
}

function AddPeople(props: Edit) {
  const { dm, close, back } = props;
  const save = useEdit(props);
  return (
    <RoomDialog title="친구 추가" close={close} pending={save.isPending}>
      <FriendPicker
        exclude={dm.members.map((m) => m.userId)}
        limit={maxDmMembers - dm.members.length}
        disabled={save.isPending}
      >
        {(chosen) => (
          <>
            {save.isError && (
              <p role="alert">
                {dmError(save.error, {
                  CANNOT_MESSAGE:
                    "추가할 수 없는 사람이 있어 아무도 추가하지 않았어요. 선택을 확인해 주세요.",
                  INVALID_REQUEST: `${maxDmMembers}명까지 참여할 수 있어요. 참여자를 확인해 주세요.`,
                })}
              </p>
            )}
            <p>새로 들어온 사람도 지난 대화를 모두 볼 수 있어요.</p>
            <footer className="cr-actions">
              <button type="button" disabled={save.isPending} onClick={back}>
                취소
              </button>
              <button
                type="button"
                className="cr-primary"
                disabled={save.isPending || !chosen.length}
                onClick={() =>
                  save.mutate(() =>
                    addDmMembers(
                      dm.channelId,
                      chosen.map((person) => person.userId),
                    ),
                  )
                }
              >
                {save.isPending
                  ? "추가하는 중…"
                  : save.isError
                    ? "다시 시도"
                    : "추가"}
              </button>
            </footer>
          </>
        )}
      </FriendPicker>
    </RoomDialog>
  );
}
