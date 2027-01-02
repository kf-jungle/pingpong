import { useDisplay } from "../../shared/display/language";
import { useSettingsEditor } from "../settings/usePreferences";
import { Fragment } from "react";
import { useMember } from "../account/account";
import { Choice } from "../room/formFields";
import { entryOutcomeUnknown, games } from "../room/roomApi";
import { Retry } from "./Retry";
import { SaveStatus } from "./SaveStatus";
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

/**
 * 서버를 더 여는 설정. 저장됐는지 모르면 지금 값을 보고 다시 고르게 한다. 고른 값을 남겨 두면
 * 그사이 다른 창에서 되돌린 것을 이름만 저장해도 다시 연다.
 */
const opening = ["visibility", "membersCanInvite"] as const;

/** 주소에 적힌 서버의 설정. 규칙은 모든 멤버가 읽고 나머지는 소유자만 바꾼다. */
export function ServerOptions() {
  const { t } = useDisplay();
  const opened = useOpenServer();
  const member = useMember();
  const { data, denied, failed, refetch } = useServer(opened?.serverId ?? null);
  if (!opened)
    return <p className="web-empty">{t("설정할 서버를 먼저 열어 주세요.")}</p>;
  if (!member)
    return (
      <p className="web-empty">{t("로그인하면 서버 설정을 볼 수 있어요.")}</p>
    );
  if (denied)
    return <p className="web-empty">{t("이 서버를 볼 수 없어요.")}</p>;
  if (!data)
    return failed ? (
      <Retry
        text={t("서버 설정을 불러오지 못했어요.")}
        retry={() => void refetch()}
      />
    ) : (
      <p role="status">{t("서버 설정을 불러오는 중이에요.")}</p>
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
      {owner && <EveryoneSetting serverId={serverId} />}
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
  const { t } = useDisplay();
  const save = useUpdateServer(server.serverId);
  const locked = save.isPending || outdated;
  const unsure = !locked && save.isError && entryOutcomeUnknown(save.error);
  const [edit, setEdit] = useEdits(server, unsure ? opening : []);
  const { name, game, visibility, membersCanInvite } = { ...server, ...edit };
  const missed = (key: keyof ServerChanges) =>
    unsure &&
    save.variables[key] !== undefined &&
    save.variables[key] !== server[key];
  const reselect = [
    missed("visibility") &&
      `바꾼 공개 여부가 반영되지 않았어요. 지금은 ${server.visibility === "public" ? "공개" : "비공개"} 서버예요.`,
    missed("membersCanInvite") &&
      `바꾼 초대 설정이 반영되지 않았어요. 지금은 ${server.membersCanInvite ? "멤버 누구나" : "정해진 사람만"} 초대할 수 있어요.`,
  ].filter(Boolean);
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
      aria-label={t("서버 설정")}
      onSubmit={(event) => {
        event.preventDefault();
        setEdit(changes);
        save.mutate(changes, { onSuccess: () => setEdit({}) });
      }}
    >
      <label className="fld">
        {t("서버 이름")}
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
        {t("대표 게임")}
        <select
          className="rev-input"
          disabled={locked}
          value={game ?? ""}
          onChange={(event) => change({ game: event.target.value || null })}
        >
          <option value="">{t("고르지 않음")}</option>
          {Object.entries(games).map(([key, label]) => (
            <option key={key} value={key}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      <div className="fld">
        {t("공개 여부")}
        <Choice
          label={t("공개 여부")}
          name="visibility"
          options={visibilities}
          value={visibility}
          disabled={locked}
          soft
          onChange={(value) => change({ visibility: value })}
        />
        <p className="mut">
          {visibility === "private"
            ? t(
                "초대받은 사람만 들어올 수 있어요. 차단 중에는 초대가 있어도 가입할 수 없어요.",
              ) +
              (changes.visibility
                ? " " + t("이미 들어온 사람은 그대로 남아요.")
                : "")
            : t(
                "로그인한 회원은 초대 없이 가입하고 지금까지 나눈 대화도 볼 수 있어요. 내보낸 멤버는 다시 가입할 수 있지만, 차단한 멤버는 해제 전까지 가입할 수 없어요.",
              )}
        </p>
      </div>
      <div className="fld">
        {t("초대할 수 있는 사람")}
        <Choice
          label={t("초대할 수 있는 사람")}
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
            ? t("멤버라면 누구나 초대 링크를 만들 수 있어요.")
            : t(
                "소유자, 관리자, 초대하기를 켠 역할만 초대 링크를 만들 수 있어요.",
              ) +
              (changes.membersCanInvite === false
                ? " " + t("저장하면 다른 멤버가 만든 링크는 멈춰요.")
                : "")}
        </p>
      </div>
      <button
        type="submit"
        className="btn pri"
        disabled={locked || Object.keys(changes).length === 0}
      >
        {save.isPending ? t("저장하는 중…") : t("저장")}
      </button>
      <SaveStatus
        save={save}
        saved={server}
        outdated={outdated}
        refetch={refetch}
        describe={(error) =>
          reselect.length > 0
            ? [...reselect, "바꾸려면 다시 골라 주세요."].join(" ")
            : "저장하지 못했어요. " + serverError(error)
        }
      />
    </form>
  );
}

function EveryoneSetting({ serverId }: { serverId: string }) {
  const { t } = useDisplay();
  const { p, save } = useSettingsEditor();
  const target = p?.targets.find(
    (v) => v.serverId === serverId && !v.channelId,
  );
  if (target?.allowEveryone == null) return null;
  return (
    <div className="fld">
      <label>
        <input
          type="checkbox"
          checked={target.allowEveryone}
          disabled={save.isPending}
          onChange={(e) =>
            save.mutate({ serverId, allowEveryone: e.target.checked })
          }
        />{" "}
        {t("멤버의 @everyone 사용 허용")}
      </label>
      <p className="mut">
        {t(
          "끄면 소유자만 @everyone을 쓸 수 있어요. 역할 멘션은 계속 사용할 수 있어요.",
        )}
      </p>
      {save.isError && (
        <span role="alert">{t("설정을 저장하지 못했어요.")}</span>
      )}
    </div>
  );
}
