import type { Channel, Onboarding } from "./serverApi";
import {
  maxRulesLength,
  maxWelcomeLength,
  onboardingError,
  useSeenRules,
  useUpdateOnboarding,
  type OnboardingChanges,
} from "./onboardingApi";
import { Retry } from "./Retry";
import { useEdits } from "./useEdits";

/** 새로 들어오는 사람에게 보여 줄 규칙과 환영 글. 소유자와 관리자가 고친다. */
export function OnboardingForm({
  serverId,
  onboarding,
  channels,
  outdated,
  refetch,
}: {
  serverId: string;
  onboarding: Onboarding;
  channels: Channel[];
  /** 마지막으로 다시 받기에 실패했다. 이미 저장된 규칙을 저장 전으로 보여 주고 있을 수 있다. */
  outdated: boolean;
  refetch: () => void;
}) {
  const saved = {
    rules: onboarding.rules ?? "",
    welcomeChannelId: onboarding.welcomeChannelId ?? "",
    welcomeText: onboarding.welcomeText ?? "",
  };
  const [edit, setEdit] = useEdits(saved);
  const save = useUpdateOnboarding(serverId);
  const locked = save.isPending || outdated;
  useSeenRules(serverId, onboarding, edit.rules === undefined);
  const value = { ...saved, ...edit };
  const rules = value.rules.trim();
  const welcomeText = value.welcomeText.trim();
  const changes: OnboardingChanges = {
    ...(rules !== saved.rules && { rules: rules || null }),
    ...(value.welcomeChannelId !== saved.welcomeChannelId && {
      welcomeChannelId: value.welcomeChannelId || null,
    }),
    ...(welcomeText !== saved.welcomeText && {
      welcomeText: welcomeText || null,
    }),
  };
  function change(next: Partial<typeof saved>) {
    save.reset();
    setEdit({ ...edit, ...next });
  }
  return (
    <form
      className="pp-stack server-options"
      aria-label="가입 안내"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(changes, { onSuccess: () => setEdit({}) });
      }}
    >
      <label className="fld">
        서버 규칙
        <textarea
          className="rev-input"
          maxLength={maxRulesLength}
          placeholder="예) 팀원을 존중해 주세요."
          disabled={locked}
          value={value.rules}
          onChange={(event) => change({ rules: event.target.value })}
        />
      </label>
      <p className="mut">
        규칙을 쓰면 새로 들어오는 사람은 읽고 동의해야 해요. 이미 들어온
        멤버에게는 규칙이 바뀌었다고 빨간 점으로 알려요.
      </p>
      <label className="fld">
        환영 글을 올릴 채널
        <select
          className="rev-input"
          disabled={locked}
          value={value.welcomeChannelId}
          onChange={(event) => change({ welcomeChannelId: event.target.value })}
        >
          <option value="">올리지 않음</option>
          {channels
            .filter((channel) => channel.type === "text")
            .map((channel) => (
              <option key={channel.channelId} value={channel.channelId}>
                {channel.name}
              </option>
            ))}
        </select>
      </label>
      {value.welcomeChannelId && (
        <label className="fld">
          환영 문구
          <input
            className="rev-input"
            maxLength={maxWelcomeLength}
            placeholder="예) 편하게 인사해 주세요!"
            disabled={locked}
            value={value.welcomeText}
            onChange={(event) => change({ welcomeText: event.target.value })}
          />
        </label>
      )}
      {value.welcomeChannelId && (
        <p className="mut">
          누가 들어오면 “하루님이 들어왔어요”와 환영 문구가 이 채널에 올라가요.
        </p>
      )}
      <button
        type="submit"
        className="btn pri"
        disabled={locked || Object.keys(changes).length === 0}
      >
        {save.isPending ? "저장하는 중…" : "가입 안내 저장"}
      </button>
      {outdated ? (
        <Retry
          text="지금 가입 안내를 확인하지 못했어요. 바꾼 값이 이미 저장됐을 수도 있으니 다시 불러와 주세요."
          retry={() => {
            save.reset();
            refetch();
          }}
        />
      ) : (
        save.error && <p role="alert">{onboardingError(save.error)}</p>
      )}
      {save.isSuccess && <p role="status">저장했어요.</p>}
    </form>
  );
}
