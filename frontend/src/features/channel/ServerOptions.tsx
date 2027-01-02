import { Fragment } from "react";
import { useMember } from "../account/account";
import { Choice } from "../room/formFields";
import { games } from "../room/roomApi";
import { Retry } from "./Retry";
import { ServerCopy } from "./ServerCopy";
import { ServerRules } from "./ServerRules";
import {
  maxNameLength,
  serverError,
  useOpenServer,
  useServer,
  useUpdateServer,
  type Server,
  type ServerChanges,
} from "./serverApi";
import { useEdits } from "./useEdits";
import "./serverOptions.css";

const visibilities = [
  { value: "private", text: "비공개" },
  { value: "public", text: "공개" },
] as const satisfies { value: Server["visibility"]; text: string }[];

const inviters = [
  { value: "everyone", text: "멤버 누구나" },
  { value: "staff", text: "정해진 사람만" },
] as const;

/** 주소에 적힌 서버의 설정. 규칙은 모든 멤버가 읽고 나머지는 소유자만 바꾼다. */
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
  const { serverId, ownerUserId } = data.server;
  const owner = ownerUserId === member.userId;
  const latest = { outdated: failed, refetch: () => void refetch() };
  return (
    <Fragment key={serverId}>
      {owner && <Options server={data.server} {...latest} />}
      <ServerRules
        serverId={serverId}
        onboarding={data.onboarding}
        channels={data.channels}
        {...latest}
      />
      {owner && <ServerCopy serverId={serverId} />}
    </Fragment>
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
  const [edit, setEdit] = useEdits(server);
  const save = useUpdateServer(server.serverId);
  const locked = save.isPending || outdated;
  const { name, game, visibility, membersCanInvite } = { ...server, ...edit };
  const changes: ServerChanges = {
    ...(name.trim() !== server.name && { name: name.trim() }),
    ...(game !== server.game && { game }),
    ...(visibility !== server.visibility && { visibility }),
    ...(membersCanInvite !== server.membersCanInvite && { membersCanInvite }),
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
            ? "초대받은 사람만 들어올 수 있어요." +
              (changes.visibility ? " 이미 들어온 사람은 그대로 남아요." : "")
            : "로그인한 회원 누구나 찾아서 들어오고, 지금까지 나눈 대화도 볼 수 있어요. 들어온 사람을 내보내는 기능은 아직 없어요."}
        </p>
      </div>
      <div className="fld">
        초대할 수 있는 사람
        <Choice
          label="초대할 수 있는 사람"
          name="inviters"
          options={inviters}
          value={membersCanInvite ? "everyone" : "staff"}
          disabled={locked}
          soft
          onChange={(value) =>
            change({ membersCanInvite: value === "everyone" })
          }
        />
        <p className="mut">
          {membersCanInvite
            ? "멤버라면 누구나 초대 링크를 만들 수 있어요."
            : "소유자, 관리자, 초대하기를 켠 역할만 초대 링크를 만들 수 있어요." +
              (changes.membersCanInvite === false
                ? " 저장하면 다른 멤버가 만든 링크는 멈춰요."
                : "")}
        </p>
      </div>
      <button
        type="submit"
        className="btn pri"
        disabled={locked || Object.keys(changes).length === 0}
      >
        {save.isPending ? "저장하는 중…" : "저장"}
      </button>
      {outdated ? (
        <Retry
          text="지금 설정을 확인하지 못했어요. 바꾼 값이 이미 저장됐을 수도 있으니 다시 불러와 주세요."
          retry={() => {
            save.reset();
            refetch();
          }}
        />
      ) : (
        save.error && <p role="alert">{serverError(save.error)}</p>
      )}
      {save.isSuccess && <p role="status">저장했어요.</p>}
    </form>
  );
}
