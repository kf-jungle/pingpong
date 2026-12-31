import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { nameLengthError, nicknameLimit } from "../room/roomApi";
import { RoomDialog } from "../room/RoomDialog";
import { useSession } from "../room/session";
import { accountError, updateMember, useAccount, useMember } from "./account";
import type { Member, MemberChange } from "./accountApi";
import { accountNotice } from "./accountNotice";
import { ConsentNotice } from "./ConsentNotice";
import { LanguageSelects } from "./LanguageSelects";
import { LogoutButton } from "./LogoutButton";
import { withdrawAiConsent } from "./logout";

function useSave() {
  return useMutation({
    mutationFn: (change: MemberChange) =>
      change.aiProcessing === false
        ? withdrawAiConsent()
        : updateMember(change),
    networkMode: "always",
  });
}
type Save = ReturnType<typeof useSave>;

function Result({ save, children }: { save: Save; children: ReactNode }) {
  if (save.isError) return <p role="alert">{accountError(save.error)}</p>;
  return save.isSuccess ? <p role="status">{children}</p> : null;
}

function SaveButton({ save, disabled }: { save: Save; disabled?: boolean }) {
  return (
    <button
      type="submit"
      className="btn pri"
      disabled={save.isPending || disabled}
    >
      {save.isPending ? "저장 중…" : "저장"}
    </button>
  );
}

function Nickname({ member }: { member: Member }) {
  const save = useSave();
  const [nickname, setNickname] = useState(member.nickname);
  const [invalid, setInvalid] = useState("");
  return (
    <form
      className="pp-stack web-settings-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = nickname.trim()
          ? nameLengthError(nickname, nicknameLimit)
          : "닉네임을 입력해 주세요.";
        setInvalid(wrong);
        if (!wrong && !save.isPending)
          save.mutate({ nickname: nickname.trim() });
      }}
    >
      <label className="fld">
        닉네임
        <input
          className="rev-input"
          name="nickname"
          value={nickname}
          aria-invalid={!!invalid || save.isError}
          onChange={(event) => {
            setNickname(event.currentTarget.value);
            setInvalid("");
            save.reset();
          }}
        />
      </label>
      <p className="mut">
        지금은 {member.nickname}#{member.tag}이에요. 닉네임을 바꿔도 번호는
        그대로예요.
      </p>
      {invalid ? (
        <p role="alert">{invalid}</p>
      ) : (
        <Result save={save}>닉네임을 바꿨어요.</Result>
      )}
      <SaveButton save={save} />
    </form>
  );
}

function Languages({ member }: { member: Member }) {
  const save = useSave();
  const inRoom = useSession((s) => !!s.current);
  const [change, setChange] = useState<
    Pick<MemberChange, "speakLang" | "listenLang">
  >({});
  return (
    <form
      className="pp-stack web-settings-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!save.isPending) save.mutate(change);
      }}
    >
      <LanguageSelects
        values={{ ...member, ...change }}
        onChange={(next) => {
          setChange({ ...change, ...next });
          save.reset();
        }}
      />
      <p className="mut">
        {inRoom
          ? "지금 참여 중인 방에는 바뀌지 않고 다음 방부터 적용돼요."
          : "방에 들어갈 때 이 언어가 먼저 선택돼요."}
      </p>
      <Result save={save}>언어를 저장했어요.</Result>
      <SaveButton save={save} disabled={!Object.keys(change).length} />
    </form>
  );
}

function AiConsent({ member }: { member: Member }) {
  const save = useSave();
  const [confirming, setConfirming] = useState(false);
  const on = member.aiProcessing === true;
  return (
    <div className="set">
      <div className="grow">
        <p>음성 사용 및 AI 통역 처리 동의</p>
        <p className="mut">
          방에 들어가거나 AI 기능을 쓰려면 필요해요. 끄면 다시 동의할 때까지 둘
          다 쓸 수 없어요.
        </p>
        <ConsentNotice
          title="음성 사용 및 AI 통역 처리"
          paragraphs={accountNotice.ai}
        />
        {save.isError && save.variables.aiProcessing === false ? (
          // 응답만 받지 못했다면 이미 꺼졌을 수도 있어 단정하지 않는다.
          <p role="alert">
            동의가 꺼지지 않았을 수 있어요. 방에 참여 중이고 마이크가 켜져
            있으면 음성 통역이 계속될 수 있어요. 동의를 다시 꺼 주세요.
          </p>
        ) : (
          <Result save={save}>동의를 변경했어요.</Result>
        )}
      </div>
      <button
        type="button"
        className="btn"
        role="switch"
        aria-label="음성 사용 및 AI 통역 처리 동의"
        aria-checked={on}
        disabled={save.isPending}
        onClick={() => {
          if (on) setConfirming(true);
          else save.mutate({ aiProcessing: true });
        }}
      >
        {save.isPending ? "저장 중" : on ? "동의함" : "동의 안 함"}
      </button>
      {confirming && (
        <RoomDialog
          title="AI 음성 처리 동의를 끌까요?"
          close={() => setConfirming(false)}
        >
          <p>
            방에 있으면 나가게 되고, 다시 동의할 때까지 방과 AI 기능을 쓸 수
            없어요.
          </p>
          <footer className="cr-actions">
            <button type="button" onClick={() => setConfirming(false)}>
              취소
            </button>
            <button
              type="button"
              className="cr-destructive"
              onClick={() => {
                setConfirming(false);
                save.mutate({ aiProcessing: false });
              }}
            >
              동의 끄기
            </button>
          </footer>
        </RoomDialog>
      )}
    </div>
  );
}

function Email({ member }: { member: Member }) {
  return (
    <div className="set">
      <div className="grow">
        <p>이메일</p>
        <p className="mut">{member.email ?? "등록된 이메일이 없어요."}</p>
      </div>
      <LogoutButton />
    </div>
  );
}

const sections = {
  "set-profile": Nickname,
  "set-translate": Languages,
  "set-privacy": AiConsent,
  "set-account": Email,
};

/** 계정에 저장하는 설정만 보여 준다. 해당하는 설정이 없는 화면에는 아무것도 넣지 않는다. */
export function AccountSettings({ id }: { id: string }) {
  const member = useMember();
  const expired = useAccount((s) => s.status === "guest" && s.expired);
  if (!Object.hasOwn(sections, id)) return null;
  const Section = sections[id as keyof typeof sections];
  if (member) return <Section member={member} />;
  return (
    <p className="mut">
      {expired
        ? "로그인이 풀렸어요. 다시 로그인하면 저장할 수 있어요. "
        : "로그인하면 이 설정을 계정에 저장할 수 있어요. "}
      <Link to="/screens/login">로그인</Link>
    </p>
  );
}
