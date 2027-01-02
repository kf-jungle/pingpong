import { useState } from "react";
import { Link } from "react-router";
import { MessageTime } from "../chat/ChannelChat";
import { RoomAvatar } from "../room/RoomAvatar";
import { ConfirmDialog } from "./ConfirmDialog";
import { dmError, dmPath, dmPreview, dmTitle, type Dm } from "./dmApi";
import { useCloseDm, useDms } from "./useDms";
import "./dm.css";

/** 그룹은 새 글이 오기 전에 다시 열 방법이 없어 먼저 확인받는다. 1:1은 실패했을 때만 연다. */
export function HideDialog({
  dm,
  hide,
  close,
}: {
  dm: Dm;
  hide: ReturnType<typeof useCloseDm>;
  close: () => void;
}) {
  return (
    <ConfirmDialog
      title={
        dm.type === "group"
          ? "이 그룹을 목록에서 숨길까요?"
          : "이 대화를 목록에서 숨길까요?"
      }
      confirm="숨기기"
      destructive={false}
      pending={hide.isPending}
      error={hide.isError ? dmError(hide.error) : undefined}
      close={close}
      submit={() => hide.mutate(dm.channelId, { onSuccess: close })}
    >
      <p>
        {dm.type === "group"
          ? "새 메시지가 올 때까지 이 그룹을 열 수 없어요. 그룹에서 나가지는 않아요."
          : "새 메시지가 오거나 친구 목록에서 다시 열면 보여요."}
      </p>
    </ConfirmDialog>
  );
}

export function DmList({ userId }: { userId: string }) {
  const dms = useDms();
  const hide = useCloseDm("hide");
  const [hiding, setHiding] = useState<Dm | null>(null);
  return (
    <div className="pg-s web-content dm-list">
      <nav className="fb" aria-label="관련 화면">
        <Link className="btn" to="/screens/friends">
          친구 목록
        </Link>
        <Link className="btn" to="/screens/dm-group">
          그룹 대화 만들기
        </Link>
      </nav>
      {dms.isPending && <p role="status">대화를 불러오고 있어요.</p>}
      {dms.data && !dms.data.length && (
        <div className="web-empty">
          아직 나눈 대화가 없어요. 친구 목록에서 대화를 시작해 보세요.
          <Link className="btn" to="/screens/friends">
            친구 목록 열기
          </Link>
        </div>
      )}
      <ul aria-label="대화 목록">
        {dms.data?.map((dm) => {
          const title = dmTitle(dm, userId);
          return (
            <li key={dm.channelId}>
              <Link to={dmPath(dm.channelId)}>
                <RoomAvatar nickname={title} />
                <span>
                  <strong>{title}</strong>
                  <span>{dmPreview(dm)}</span>
                </span>
                {dm.lastMessage && (
                  <MessageTime value={dm.lastMessage.createdAt} />
                )}
              </Link>
              <button
                type="button"
                className="btn"
                aria-label={title + " 숨기기"}
                disabled={hide.isPending}
                onClick={() => {
                  hide.reset();
                  if (dm.type === "group") setHiding(dm);
                  else
                    hide.mutate(dm.channelId, { onError: () => setHiding(dm) });
                }}
              >
                숨기기
              </button>
            </li>
          );
        })}
      </ul>
      {dms.isError && (
        <p role="alert">
          대화 목록을 불러오지 못했어요.{" "}
          <button
            type="button"
            className="btn"
            disabled={dms.isFetching}
            onClick={() => void dms.refetch()}
          >
            다시 시도
          </button>
        </p>
      )}
      {dms.hasNextPage && !dms.isError && (
        <button
          type="button"
          className="btn"
          disabled={dms.isFetching}
          onClick={() => void dms.fetchNextPage()}
        >
          {dms.isFetchingNextPage ? "불러오는 중…" : "더 보기"}
        </button>
      )}
      {hiding && (
        <HideDialog dm={hiding} hide={hide} close={() => setHiding(null)} />
      )}
    </div>
  );
}

/** 왼쪽 메뉴에 최근 대화만 보인다. 나머지는 전체 목록에서 찾는다. */
export function RecentDms({
  userId,
  currentId,
  onSelect,
}: {
  userId: string;
  currentId: string | null;
  onSelect: () => void;
}) {
  const dms = useDms();
  if (!dms.data)
    return dms.isError ? (
      <button
        type="button"
        className="sy-item"
        disabled={dms.isFetching}
        onClick={() => void dms.refetch()}
      >
        대화 목록 다시 불러오기
      </button>
    ) : null;
  return dms.data.slice(0, 20).map((dm) => {
    const title = dmTitle(dm, userId);
    return (
      <Link
        key={dm.channelId}
        className="sy-item"
        to={dmPath(dm.channelId)}
        aria-current={dm.channelId === currentId ? "page" : undefined}
        onClick={onSelect}
      >
        <RoomAvatar nickname={title} />
        <span className="t" title={title}>
          {title}
        </span>
      </Link>
    );
  });
}
