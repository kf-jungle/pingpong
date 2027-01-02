import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { nameLengthError, nicknameLimit } from "../room/roomApi";
import { RoomDialog } from "../room/RoomDialog";
import { useSession } from "../room/session";
import { ProfileForm } from "../profile/ProfileForm";
import { bioLimit, statusMessageLimit } from "../profile/profileApi";
import { ServerProfileSettings } from "../profile/ServerProfileSettings";
import { ApiError } from "../../shared/api/client";
import {
  accountError,
  checkAccount,
  updateMember,
  updatePassword,
  useAccount,
  useMember,
} from "./account";
import type { Member, MemberChange } from "./accountApi";
import { accountNotice } from "./accountNotice";
import { passwordError } from "./accountRules";
import { ConsentNotice } from "./ConsentNotice";
import { LanguageSelects } from "./LanguageSelects";
import { LogoutButton } from "./LogoutButton";
import { withdrawAiConsent } from "./logout";
import { PasswordField } from "./PasswordField";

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

function Profile({ member }: { member: Member }) {
  return (
    <>
      <Nickname member={member} />
      {/* 이전 서버는 소개를 저장하지 못하는데도 성공으로 답한다. */}
      {member.bio !== undefined && (
        <ProfileForm
          key={member.userId}
          fields={{
            statusMessage: {
              label: "상태 메시지",
              limit: statusMessageLimit,
              saved: member.statusMessage,
            },
            bio: {
              label: "자기소개",
              limit: bioLimit,
              saved: member.bio,
              multiline: true,
            },
          }}
          save={(change) =>
            updateMember({ ...change, expectedUserId: member.userId })
          }
          message={(error) =>
            error instanceof ApiError && error.code === "FORBIDDEN"
              ? "로그인한 계정이 바뀌었어요. 새로고침한 뒤 다시 저장해 주세요."
              : accountError(error)
          }
          done="프로필을 저장했어요."
        >
          <p className="mut">
            같은 서버 멤버, 친구, 친구 요청이 대기 중인 상대, 같은 대화의
            참여자에게 보여요.
          </p>
        </ProfileForm>
      )}
    </>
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

function Password({ member }: { member: Member }) {
  const inRoom = useSession((s) => !!s.current);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [invalid, setInvalid] = useState({ current: "", next: "" });
  const save = useMutation({
    mutationFn: updatePassword,
    networkMode: "always",
    onSuccess() {
      setCurrent("");
      setNext("");
    },
    onError() {
      // 다른 기기에서 먼저 비밀번호를 정했다면 현재 비밀번호 칸을 보여 준다.
      if (!member.hasPassword) void checkAccount();
    },
  });
  const code = save.error instanceof ApiError ? save.error.code : "";
  const changed = () => {
    setInvalid({ current: "", next: "" });
    save.reset();
  };
  return (
    <form
      className="pp-stack web-settings-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = {
          current:
            member.hasPassword && !current
              ? "현재 비밀번호를 입력해 주세요."
              : "",
          next: passwordError(next),
        };
        setInvalid(wrong);
        if (!wrong.current && !wrong.next && !save.isPending)
          save.mutate({
            current: member.hasPassword ? current : undefined,
            next,
          });
      }}
    >
      <p>{member.hasPassword ? "비밀번호 변경" : "비밀번호 설정"}</p>
      {member.hasPassword ? (
        <PasswordField
          label="현재 비밀번호"
          value={current}
          error={
            invalid.current ||
            (code === "LOGIN_FAILED" ? "현재 비밀번호가 맞지 않아요." : "")
          }
          onChange={(value) => {
            setCurrent(value);
            changed();
          }}
        />
      ) : null}
      {member.hasPassword ? (
        code !== "PASSWORD_RESET_REQUIRED" && (
          <p className="sm mut">
            현재 비밀번호를 잊었다면{" "}
            {inRoom ? (
              "방에서 나온 뒤 비밀번호 찾기를 이용해 주세요."
            ) : (
              <Link className="pp-link" to="/screens/password">
                비밀번호 찾기
              </Link>
            )}
          </p>
        )
      ) : (
        <p className="mut">
          비밀번호를 정하면 Google 없이 이메일로도 로그인할 수 있어요.
        </p>
      )}
      <PasswordField
        label="새 비밀번호"
        account={member.email}
        isNew
        value={next}
        error={
          invalid.next ||
          (code === "PASSWORD_NOT_ALLOWED" ? accountError(save.error) : "")
        }
        onChange={(value) => {
          setNext(value);
          changed();
        }}
      />
      {save.isSuccess && (
        <p role="status">
          비밀번호를 {save.variables.current === undefined ? "설정했" : "바꿨"}
          어요. 다른 기기에서는 로그아웃했어요.
        </p>
      )}
      {code === "PASSWORD_RESET_REQUIRED" ? (
        <p role="alert">
          비밀번호를 5번 틀려 잠갔어요.{" "}
          {inRoom ? (
            "방에서 나온 뒤 비밀번호 찾기를 이용해 주세요."
          ) : (
            <Link className="pp-link" to="/screens/password">
              비밀번호 찾기로 이동
            </Link>
          )}
        </p>
      ) : (
        save.isError &&
        code !== "LOGIN_FAILED" &&
        code !== "PASSWORD_NOT_ALLOWED" && (
          <p role="alert">
            {accountError(
              save.error,
              "비밀번호가 바뀌었는지 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요. 현재 비밀번호가 맞지 않다고 나오면 이미 바뀐 거예요.",
            )}
          </p>
        )
      )}
      <button type="submit" className="btn pri" disabled={save.isPending}>
        {save.isPending ? "저장 중…" : "저장"}
      </button>
    </form>
  );
}

function Login({ member }: { member: Member }) {
  return (
    <>
      <Email member={member} />
      <Password member={member} />
    </>
  );
}

const sections = {
  "set-profile": Profile,
  "set-server-profile": ServerProfileSettings,
  "set-translate": Languages,
  "set-privacy": AiConsent,
  "set-account": Login,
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
