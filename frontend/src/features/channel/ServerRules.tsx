import { useEffect } from "react";
import { OnboardingForm } from "./OnboardingForm";
import type { Channel, Onboarding } from "./serverApi";
import { useSeenRules } from "./onboardingApi";
import "./serverRules.css";

/** 멤버는 규칙을 읽고 소유자와 관리자는 고친다. 화면에 보이면 읽은 것으로 저장해 빨간 점을 지운다. */
export function ServerRules({
  serverId,
  onboarding,
  channels,
}: {
  serverId: string;
  onboarding: Onboarding;
  channels: Channel[];
}) {
  const { rules, rulesVersion, rulesUnread, canEdit } = onboarding;
  const { mutate: markSeen } = useSeenRules(serverId);
  useEffect(() => {
    if (rulesUnread) markSeen(rulesVersion);
  }, [markSeen, rulesUnread, rulesVersion]);
  if (canEdit)
    return (
      <OnboardingForm
        serverId={serverId}
        onboarding={onboarding}
        channels={channels}
      />
    );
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
