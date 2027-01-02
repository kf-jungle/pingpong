import type { ReactNode } from "react";
import { languageNames } from "../glossary/termList";
import { gameName, mapName } from "../room/roomApi";
import { filledDraft, knownDraft } from "../room/roomDraft";
import { langSchema, type AgentConfirm } from "../room/roomSchemas";
import { answerAgentConfirm, type RoomSessionState } from "../room/roomSession";
import "./agentReply.css";

type Card = { label: string; no: string; yes: string; body: ReactNode };

function Rows({ rows }: { rows: [name: string, value: ReactNode][] }) {
  return (
    <dl>
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 확인 창의 내용. 확인을 받는 명령을 더하면 roomSchemas의 값과 여기에 한 가지씩 적는다. */
function describe(confirm: AgentConfirm): Card {
  const title = <p className="agent-confirm-title">{confirm.text}</p>;
  switch (confirm.name) {
    case "upsert_room_glossary":
      return {
        label: "용어 바꾸기 확인",
        no: "그대로 두기",
        yes: "이 방에서 쓰기",
        body: <TermChange {...confirm.values} />,
      };
    case "create_room": {
      // 말하지 않은 값도 실제로 만들어질 값으로 보여 준다.
      const room = filledDraft(knownDraft(confirm.values));
      return {
        label: "방 만들기 확인",
        no: "취소",
        yes: "나가고 만들기",
        body: (
          <>
            {title}
            <Rows
              rows={[
                ["방 이름", room.name],
                ["게임", room.game && gameName(room.game)],
                ...(room.game && room.map
                  ? [["맵", mapName(room.game, room.map)] as [string, string]]
                  : []),
                ["인원", room.capacity + "명"],
                [
                  "공개 범위",
                  room.visibility === "public" ? "공개" : "비공개 · 초대만",
                ],
              ]}
            />
          </>
        ),
      };
    }
    case "invite_friend":
      return {
        label: "친구 초대 확인",
        no: "취소",
        yes: "초대 보내기",
        body: (
          <>
            {title}
            <Rows
              rows={[
                ["친구", confirm.values.nickname + "#" + confirm.values.tag],
              ]}
            />
          </>
        ),
      };
    case "remove_participant":
      return {
        label: "내보내기 확인",
        no: "취소",
        yes: "내보내기",
        body: (
          <>
            {title}
            {confirm.values.changesInvite && (
              <p>게스트라서 이 방의 초대 링크와 방 코드도 바뀌어요.</p>
            )}
          </>
        ),
      };
    case "change_game": {
      const { oldGame, newGame } = confirm.values;
      return {
        label: "게임 바꾸기 확인",
        no: "취소",
        yes: "바꾸기",
        body: (
          <>
            {title}
            <Rows
              rows={[
                ...(oldGame
                  ? [["지금 게임", gameName(oldGame)] as [string, string]]
                  : []),
                ["바꿀 게임", gameName(newGame)],
              ]}
            />
          </>
        ),
      };
    }
  }
}

function TermChange({
  sourceText,
  oldMeaning,
  newMeaning,
  translations,
}: Extract<AgentConfirm, { name: "upsert_room_glossary" }>["values"]) {
  return (
    <>
      <p className="agent-confirm-term">
        <b>{sourceText}</b>
        <span aria-hidden="true">→</span>
        <span className="sr-only">의 뜻을 </span>
        <b>{newMeaning}</b>
      </p>
      {oldMeaning && <p>지금 뜻: {oldMeaning}</p>}
      {translations ? (
        <Rows
          rows={langSchema.options
            .filter((lang) => translations[lang])
            .map((lang) => [
              languageNames[lang],
              <span lang={lang}>{translations[lang]}</span>,
            ])}
        />
      ) : (
        <p>번역을 만들고 있어요.</p>
      )}
    </>
  );
}

/** 명령을 실행해도 되는지 묻는다. 화면 아래 알림과 AI 창이 함께 쓴다. */
export function ConfirmCard({
  confirm,
}: {
  confirm: NonNullable<RoomSessionState["agentConfirm"]>;
}) {
  const { commandId, answered } = confirm;
  const { label, no, yes, body } = describe(confirm);
  return (
    <section className="agent-confirm" aria-label={label}>
      {body}
      <div className="agent-confirm-actions">
        <button
          type="button"
          disabled={answered}
          onClick={() => answerAgentConfirm(commandId, false)}
        >
          {no}
        </button>
        <button
          type="button"
          className="agent-confirm-yes"
          disabled={answered}
          onClick={() => answerAgentConfirm(commandId, true)}
        >
          {yes}
        </button>
      </div>
    </section>
  );
}
