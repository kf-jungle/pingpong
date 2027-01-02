import { useDisplay } from "../../shared/display/language";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useMember } from "../account/account";
import { gameName } from "../room/roomApi";
import {
  deleteGlossarySet,
  deleteSetErrorMessage,
  glossarySetsKey,
  listGlossarySets,
  listSetTerms,
  loadGlossarySet,
  loadSetErrorMessage,
  maxSetNameLength,
  saveGlossarySet,
  saveSetErrorMessage,
  type GlossarySet,
} from "./glossarySetApi";
import {
  roomGameChanged,
  roomTermsKey,
  type RoomTermSession,
} from "./roomTerms";

const MINE = "";

/** 이 방의 용어를 저장해 두고, 저장한 용어집을 이 방에 불러온다. */
export function GlossarySets({
  session,
  game,
  listedGame,
  host,
  hasTerms,
  onBack,
}: {
  session: RoomTermSession;
  game: string;
  /** 이 화면을 열기 전 용어 목록에서 본 게임 */
  listedGame: string;
  host: boolean;
  /** 이 방에 저장할 용어가 있는지 */
  hasTerms: boolean;
  onBack: () => void;
}) {
  const { t } = useDisplay();
  const client = useQueryClient();
  const member = useMember();
  const queryKey = glossarySetsKey(member?.userId);
  const sets = useQuery({
    queryKey,
    queryFn: ({ signal }) => listGlossarySets(signal),
    enabled: !!member,
    networkMode: "always",
    retry: false,
  });
  const [name, setName] = useState("");
  const [serverId, setServerId] = useState(MINE);
  // 화면을 연 뒤 방장이 게임을 바꾸면 한 번 거절된다. 알린 뒤에는 지금 게임의 용어로 저장한다.
  const [seenGame, setSeenGame] = useState(listedGame);
  /** 지울지 한 번 더 묻고 있는 용어집 */
  const [asking, setAsking] = useState<string>();
  /** 안의 용어를 펼쳐 보고 있는 용어집 */
  const [shown, setShown] = useState<string>();
  const back = useRef<HTMLButtonElement>(null);
  // 누른 버튼이 사라져 키보드 위치가 창 밖으로 빠지지 않게 한다.
  useEffect(() => back.current?.focus({ preventScroll: true }), []);

  const reread = () => client.invalidateQueries({ queryKey });
  const save = useMutation({
    networkMode: "always",
    mutationFn: (to: string) =>
      saveGlossarySet(session.roomId, {
        name: name.trim(),
        serverId: to || undefined,
        game: seenGame,
      }),
    onSuccess: () => setName(""),
    // 다른 이유로 실패했으면 바뀐 게임을 아직 알리지 않았다. 다음 저장도 한 번 거절돼야 한다.
    onError: (error) => {
      if (roomGameChanged(error)) setSeenGame(game);
    },
    // 실패해도 권한이 바뀌었거나 이미 저장됐을 수 있어 목록을 다시 읽는다.
    onSettled: reread,
  });
  const load = useMutation({
    networkMode: "always",
    mutationFn: (set: GlossarySet) => loadGlossarySet(session, set.setId),
    onSettled: () =>
      client.invalidateQueries({ queryKey: roomTermsKey(session.roomId) }),
  });
  const remove = useMutation({
    networkMode: "always",
    mutationFn: (set: GlossarySet) => deleteGlossarySet(set.setId),
    onSettled: reread,
  });
  const busy = save.isPending || load.isPending || remove.isPending;
  /** 앞에서 한 일의 결과를 지워, 지금 한 일의 결과만 보여 준다. */
  function start() {
    setAsking(undefined);
    save.reset();
    load.reset();
    remove.reset();
  }

  const { items = [], saveTo = [] } = sets.data ?? {};
  // 고른 서버의 권한을 잃으면 내 용어집으로 돌아간다.
  if (sets.data && serverId && !saveTo.some((it) => it.serverId === serverId))
    setServerId(MINE);

  const error = save.isError
    ? saveSetErrorMessage(save.error, !!save.variables)
    : load.isError
      ? loadSetErrorMessage(load.error)
      : remove.isError
        ? deleteSetErrorMessage(remove.error)
        : undefined;
  const status = save.isSuccess
    ? "‘" + save.data.name + "’ 용어집으로 저장했어요."
    : load.isSuccess
      ? loadedMessage(load.data, load.variables)
      : remove.isSuccess
        ? "용어집을 지웠어요. 이미 불러온 방의 용어는 그대로예요."
        : "";
  // 누른 버튼은 그동안 잠기거나 지운 줄과 함께 사라진다.
  const done = !!(error || status);
  useEffect(() => {
    if (done && document.activeElement === document.body)
      back.current?.focus({ preventScroll: true });
  }, [done, sets.data]);

  return (
    <div className="room-terms">
      <div className="term-heading">
        <button
          type="button"
          ref={back}
          className="term-add term-back"
          onClick={onBack}
        >
          <ArrowLeft size={14} strokeWidth={2.4} aria-hidden="true" />
          {t("용어 목록")}
        </button>
      </div>
      <div className="term-list term-sets">
        {!member ? (
          <p className="term-note">
            {t(
              "로그인하고 들어온 방에서는 용어집을 저장하고 다른 방에서 불러올 수 있어요.",
            )}
          </p>
        ) : (
          <>
            <form
              aria-label={t("이 방의 용어 저장")}
              onSubmit={(event) => {
                event.preventDefault();
                if (busy || !hasTerms || !name.trim()) return;
                start();
                save.mutate(serverId);
              }}
            >
              <h3>{t("이 방의 용어 저장")}</h3>
              {hasTerms ? (
                <>
                  <input
                    aria-label={t("용어집 이름")}
                    placeholder={t("예: 우리 팀 콜")}
                    maxLength={maxSetNameLength}
                    value={name}
                    readOnly={save.isPending}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <select
                    aria-label={t("저장할 곳")}
                    value={serverId}
                    disabled={save.isPending}
                    onChange={(event) => setServerId(event.target.value)}
                  >
                    <option value={MINE}>{t("내 용어집")}</option>
                    {saveTo.map((server) => (
                      <option key={server.serverId} value={server.serverId}>
                        {server.name} {t("서버")}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="term-save"
                    disabled={busy}
                    aria-disabled={!name.trim()}
                  >
                    {save.isPending ? t("저장 중") : t("저장")}
                  </button>
                </>
              ) : (
                <p>{t("이 방에서 고친 용어가 있어야 저장할 수 있어요.")}</p>
              )}
            </form>
            {error && (
              <p role="alert" className="term-note">
                {t(error)}
              </p>
            )}
            <p role="status" className={status ? "term-note" : "sr-only"}>
              {t(status)}
            </p>
            <section aria-label={t("저장한 용어집")}>
              <h3>{t("저장한 용어집")}</h3>
              {sets.isPending ? (
                <p className="term-note">{t("용어집을 불러오고 있어요.")}</p>
              ) : sets.isError ? (
                <p role="alert" className="term-note">
                  {t("저장한 용어집을 불러오지 못했어요.")}
                  <button type="button" onClick={() => void sets.refetch()}>
                    {t("다시 불러오기")}
                  </button>
                </p>
              ) : items.length ? (
                <ul>
                  {items.map((set) => (
                    <li key={set.setId} className="term-set">
                      <button
                        type="button"
                        className="term-set-name"
                        aria-expanded={shown === set.setId}
                        title={
                          shown === set.setId ? t("접기") : t("안의 용어 보기")
                        }
                        onClick={() =>
                          setShown(shown === set.setId ? undefined : set.setId)
                        }
                      >
                        {set.name}
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                      <small>{describe(set)}</small>
                      {asking === set.setId ? (
                        <div>
                          <button
                            type="button"
                            className="term-cancel"
                            onClick={() => setAsking(undefined)}
                          >
                            {t("취소")}
                          </button>
                          <button
                            type="button"
                            className="term-remove"
                            aria-label={set.name + " " + t("정말 삭제")}
                            onClick={() => {
                              start();
                              remove.mutate(set);
                            }}
                          >
                            {t("정말 삭제")}
                          </button>
                        </div>
                      ) : (
                        <div>
                          {set.canDelete && (
                            <button
                              type="button"
                              className="term-cancel"
                              aria-label={set.name + " " + t("삭제")}
                              disabled={busy}
                              onClick={() => {
                                start();
                                setAsking(set.setId);
                              }}
                            >
                              {t("삭제")}
                            </button>
                          )}
                          {host && (
                            <button
                              type="button"
                              className="term-load"
                              aria-label={set.name + " " + t("불러오기")}
                              disabled={busy}
                              onClick={() => {
                                start();
                                load.mutate(set);
                              }}
                            >
                              {t("불러오기")}
                            </button>
                          )}
                        </div>
                      )}
                      {shown === set.setId && (
                        <SetTerms
                          set={set}
                          queryKey={[...queryKey, set.setId]}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="term-note">{t("아직 저장한 용어집이 없어요.")}</p>
              )}
              {!host && items.length > 0 && (
                <p className="term-note">
                  {t("불러오기는 방장만 할 수 있어요.")}
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );

  function describe(set: GlossarySet) {
    return [
      set.server ? set.server.name + " 서버" : "내 용어집",
      set.game && set.game !== game && gameName(set.game),
      "용어 " + set.termCount + "개",
    ]
      .filter(Boolean)
      .join(" · ");
  }
}

/** 불러오기 전에 무엇이 들었는지 보여 준다. */
function SetTerms({
  set,
  queryKey,
}: {
  set: GlossarySet;
  queryKey: unknown[];
}) {
  const { t } = useDisplay();
  const terms = useQuery({
    queryKey,
    queryFn: ({ signal }) => listSetTerms(set.setId, signal),
    // 다시 펼칠 때 그사이 지워졌거나 볼 수 없게 된 용어가 먼저 보이지 않게 한다.
    gcTime: 0,
    networkMode: "always",
    retry: false,
  });
  if (terms.isPending)
    return <p className="term-note">{t("용어를 읽고 있어요.")}</p>;
  if (terms.isError)
    return (
      <p role="alert" className="term-note">
        {t("용어를 읽지 못했어요. 지워진 용어집일 수 있어요.")}
        <button type="button" onClick={() => void terms.refetch()}>
          {t("다시 읽기")}
        </button>
      </p>
    );
  return (
    <ul aria-label={set.name + t("의 용어")}>
      {terms.data.map((term) => (
        <li key={term.sourceLang + term.sourceText}>
          <b>{term.sourceText}</b>
          <span>
            {term.aliasOf ?? Object.values(term.translations).join(" · ")}
          </span>
          {(term.aliasOf || term.meaning) && (
            <small>{term.aliasOf ? t("별명") : term.meaning}</small>
          )}
        </li>
      ))}
    </ul>
  );
}

function loadedMessage(
  { added, kept, hidden }: { added: number; kept: number; hidden: number },
  set: GlossarySet,
) {
  if (!added) return "모두 이 방에 이미 있는 용어라 그대로 뒀어요.";
  const now = added - hidden;
  return [
    now && now + "개를 불러왔어요. 다음 말부터 써요.",
    hidden &&
      set.game &&
      hidden + "개는 방의 게임을 " + gameName(set.game) + "로 바꾸면 보여요.",
    kept && kept + "개는 이 방에 이미 있어서 그대로 뒀어요.",
  ]
    .filter(Boolean)
    .join(" ");
}
