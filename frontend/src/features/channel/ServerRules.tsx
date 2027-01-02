import { useEffect } from "react";
import { serverError, type Onboarding } from "./serverApi";
import {
  maxRulesLength,
  useSeenRules,
  useUpdateOnboarding,
} from "./onboardingApi";
import { useEdits } from "./useEdits";
import "./serverRules.css";

/** 멤버는 규칙을 읽고 소유자와 관리자는 고친다. 화면에 보이면 읽은 것으로 저장해 빨간 점을 지운다. */
export function ServerRules({
  serverId,
  onboarding,
}: {
  serverId: string;
  onboarding: Onboarding;
}) {
  const { rules, rulesVersion, rulesUnread, canEdit } = onboarding;
  const { mutate: markSeen } = useSeenRules(serverId);
  useEffect(() => {
    if (rulesUnread) markSeen(rulesVersion);
  }, [markSeen, rulesUnread, rulesVersion]);
  if (canEdit) return <RulesForm serverId={serverId} rules={rules} />;
  return (
    <section className="server-rules" aria-label="서버 규칙">
      <b>서버 규칙</b>
      {rules ? (
        <p className="server-rules-text">{rules}</p>
      ) : (
        <p className="mut">아직 규칙이 없어요.</p>
      )}
    </section>
  );
}

function RulesForm({
  serverId,
  rules,
}: {
  serverId: string;
  rules: string | null;
}) {
  const saved = { rules: rules ?? "" };
  const [edit, setEdit] = useEdits(saved);
  const save = useUpdateOnboarding(serverId);
  const value = { ...saved, ...edit };
  const changed = value.rules.trim() !== saved.rules;
  return (
    <form
      className="pp-stack server-options"
      aria-label="서버 규칙"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(
          { rules: value.rules.trim() || null },
          { onSuccess: () => setEdit({}) },
        );
      }}
    >
      <label className="fld">
        서버 규칙
        <textarea
          className="rev-input"
          rows={5}
          maxLength={maxRulesLength}
          placeholder="예) 팀원을 존중해 주세요."
          disabled={save.isPending}
          value={value.rules}
          onChange={(event) => {
            save.reset();
            setEdit({ ...edit, rules: event.target.value });
          }}
        />
      </label>
      <p className="mut">
        규칙을 쓰면 새로 들어오는 사람은 읽고 동의해야 해요. 이미 들어온
        멤버에게는 규칙이 바뀌었다고 빨간 점으로 알려요.
      </p>
      <button
        type="submit"
        className="btn pri"
        disabled={save.isPending || !changed}
      >
        {save.isPending ? "저장하는 중…" : "규칙 저장"}
      </button>
      {save.error && <p role="alert">{serverError(save.error)}</p>}
      {save.isSuccess && <p role="status">저장했어요.</p>}
    </form>
  );
}
