import { useDisplay } from "../../shared/display/language";
import { OnboardingForm } from "./OnboardingForm";
import type { Channel, Onboarding } from "./serverApi";
import { useSeenRules } from "./onboardingApi";
import "./serverRules.css";

/** 멤버는 규칙을 읽고 소유자와 관리자는 고친다. */
export function ServerRules({
  serverId,
  onboarding,
  ...form
}: {
  serverId: string;
  onboarding: Onboarding;
  channels: Channel[];
  outdated: boolean;
  refetch: () => void;
}) {
  return onboarding.canEdit ? (
    <OnboardingForm serverId={serverId} onboarding={onboarding} {...form} />
  ) : (
    <Rules serverId={serverId} onboarding={onboarding} />
  );
}

function Rules({
  serverId,
  onboarding,
}: {
  serverId: string;
  onboarding: Onboarding;
}) {
  const { t } = useDisplay();
  useSeenRules(serverId, onboarding);
  return (
    <section className="server-rules" aria-label={t("서버 규칙")}>
      <b>{t("서버 규칙")}</b>
      {onboarding.rules ? (
        <p className="server-rules-text">{onboarding.rules}</p>
      ) : (
        <p className="mut">{t("아직 규칙이 없어요.")}</p>
      )}
    </section>
  );
}
