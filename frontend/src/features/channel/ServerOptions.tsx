import { useState } from "react";
import { useMember } from "../account/account";
import { Choice } from "../room/formFields";
import { entryOutcomeUnknown, games } from "../room/roomApi";
import { Retry } from "./Retry";
import {
  maxNameLength,
  serverError,
  useOpenServer,
  useServer,
  useUpdateServer,
  type Server,
  type ServerChanges,
} from "./serverApi";
import "./serverOptions.css";

const visibilities = [
  { value: "private", text: "비공개" },
  { value: "public", text: "공개" },
] as const satisfies { value: Server["visibility"]; text: string }[];

/** 주소에 적힌 서버의 이름, 대표 게임, 공개 여부. 소유자만 바꾼다. */
export function ServerOptions() {
  const opened = useOpenServer();
  const member = useMember();
  const { data, denied, failed, refetch } = useServer(opened?.serverId ?? null);
  if (!opened)
    return <p className="web-empty">설정할 서버를 먼저 열어 주세요.</p>;
  if (!member)
    return <p className="web-empty">로그인하면 서버 설정을 볼 수 있어요.</p>;
  if (denied) return <p className="web-empty">이 서버를 볼 수 없어요.</p>;
  if (!data)
    return failed ? (
      <Retry
        text="서버 설정을 불러오지 못했어요."
        retry={() => void refetch()}
      />
    ) : (
      <p role="status">서버 설정을 불러오는 중이에요.</p>
    );
  if (data.server.ownerUserId !== member.userId)
    return <p className="web-empty">이 설정은 서버 소유자만 바꿀 수 있어요.</p>;
  return (
    <Options
      key={data.server.serverId}
      server={data.server}
      outdated={failed}
      refetch={() => void refetch()}
    />
  );
}

function Options({
  server,
  outdated,
  refetch,
}: {
  server: Server;
  /** 마지막으로 다시 받기에 실패했다. 이미 공개된 서버를 비공개로 보여 주고 있을 수 있다. */
  outdated: boolean;
  refetch: () => void;
}) {
  // 고친 값만 보낸다. 다른 창에서 바꾼 값을 되돌리지 않는다.
  const [edit, setEdit] = useState<ServerChanges>({});
  const save = useUpdateServer(server.serverId);
  const locked = save.isPending || outdated;
  const differs = ([key, value]: [string, unknown]) =>
    value !== server[key as keyof ServerChanges];
  // 저장됐는지 모르면 공개 여부는 지금 값을 보고 다시 고르게 한다. 그사이 다른 창에서
  // 비공개로 되돌렸으면 이름만 저장해도 다시 공개하기 때문이다.
  const reselect = !locked && save.isError && entryOutcomeUnknown(save.error);
  // 서버 값과 같아진 것은 바로 잊는다. 남겨 두면 다른 창에서 비공개로 바꾼 서버를
  // 이 창에서 저장할 때 다시 공개한다.
  const pending = Object.entries(edit).filter(
    (entry) => differs(entry) && !(reselect && entry[0] === "visibility"),
  );
  if (pending.length < Object.keys(edit).length)
    setEdit(Object.fromEntries(pending));
  const { name, game, visibility } = { ...server, ...edit };
  const changes: ServerChanges = {
    ...(name.trim() !== server.name && { name: name.trim() }),
    ...(game !== server.game && { game }),
    ...(visibility !== server.visibility && { visibility }),
  };
  function change(value: ServerChanges) {
    save.reset();
    setEdit({ ...edit, ...value });
  }
  return (
    <form
      className="pp-stack server-options"
      aria-label="서버 설정"
      onSubmit={(event) => {
        event.preventDefault();
        setEdit(changes);
        save.mutate(changes, { onSuccess: () => setEdit({}) });
      }}
    >
      <label className="fld">
        서버 이름
        <input
          className="rev-input"
          required
          maxLength={maxNameLength}
          disabled={locked}
          value={name}
          onChange={(event) => change({ name: event.target.value })}
        />
      </label>
      <label className="fld">
        대표 게임
        <select
          className="rev-input"
          disabled={locked}
          value={game ?? ""}
          onChange={(event) => change({ game: event.target.value || null })}
        >
          <option value="">고르지 않음</option>
          {Object.entries(games).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="fld">
        공개 여부
        <Choice
          label="공개 여부"
          name="visibility"
          options={visibilities}
          value={visibility}
          disabled={locked}
          soft
          onChange={(value) => change({ visibility: value })}
        />
        <p className="mut">
          {visibility === "private"
            ? "초대받은 사람만 들어올 수 있어요. 차단 중에는 초대가 있어도 가입할 수 없어요." +
              (changes.visibility ? " 이미 들어온 사람은 그대로 남아요." : "")
            : "로그인한 회원은 초대 없이 가입하고 지금까지 나눈 대화도 볼 수 있어요. 내보낸 멤버는 다시 가입할 수 있지만, 차단한 멤버는 해제 전까지 가입할 수 없어요."}
        </p>
      </div>
      <button
        type="submit"
        className="btn pri"
        disabled={locked || Object.keys(changes).length === 0}
      >
        {save.isPending ? "저장하는 중…" : "저장"}
      </button>
      {save.isPending ? null : outdated ? (
        <Retry
          text="지금 설정을 확인하지 못했어요. 바꾼 값이 이미 저장됐을 수도 있으니 다시 불러와 주세요."
          retry={refetch}
        />
      ) : save.error && Object.entries(save.variables).some(differs) ? (
        <p role="alert">
          {reselect &&
          save.variables.visibility &&
          save.variables.visibility !== server.visibility
            ? `바꾼 공개 여부가 반영되지 않았어요. 지금은 ${server.visibility === "public" ? "공개" : "비공개"} 서버예요. 바꾸려면 다시 골라 주세요.`
            : "저장하지 못했어요. " + serverError(save.error)}
        </p>
      ) : (
        // 응답이 끊겼어도 다시 받은 값이 보낸 값과 같으면 저장된 것이다.
        (save.isSuccess || save.error) && <p role="status">저장했어요.</p>
      )}
    </form>
  );
}
