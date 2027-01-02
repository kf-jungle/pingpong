import {
  useId,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react";
import { Choice, LanguageChoice } from "../room/formFields";
import { gameName, isGameChosen } from "../room/roomApi";
import { langSchema, type Lang, type Term } from "../room/roomSchemas";
import type { GlossaryTerm } from "./roomTerms";
import { languageNames as languages, targetOf, type Draft } from "./termList";

const examples: Record<string, string> = {
  ko: "예: 노란집",
  en: "예: yellow house",
};

/** 목록의 줄 아래에 펼쳐 용어를 고치거나 새로 적는다. */
export function TermForm({
  draft,
  adding,
  folding,
  inRoom,
  byDefault,
  shown,
  game,
  allGames,
  roomLangs,
  people,
  tried,
  busy,
  loaded,
  previewFailed,
  error,
  movedTo,
  onChange,
  onChangeSource,
  onPreview,
  onRemove,
  onCancel,
  onSubmit,
}: {
  draft: Draft;
  /** 목록에 없는 용어를 적고 있다. 용어와 언어도 바꿀 수 있다. */
  adding: boolean;
  /** 접히는 동안만 남겨 둔 칸 */
  folding: boolean;
  inRoom?: Term;
  byDefault?: GlossaryTerm;
  /** 지금 쓰는 번역과 뜻 */
  shown?: Draft["seen"];
  /** 방에서 하는 게임 */
  game: string;
  /** 모든 게임에서 쓰는지 */
  allGames: boolean;
  /** 이 방에서 쓰는 언어 */
  roomLangs: readonly Lang[];
  /** 지금 방에 있는 사람. 나도 들어 있다. */
  people: readonly Person[];
  /** 빈칸으로 저장을 눌렀다. */
  tried: boolean;
  busy?: "saving" | "removing" | "previewing";
  /** 방 용어를 읽었다. 지금 번역을 모르는 채로 저장하면 다른 사람이 고친 용어를 덮어쓸 수 있다. */
  loaded: boolean;
  previewFailed: boolean;
  error?: string;
  /** 적는 사이 바뀐 방의 게임 */
  movedTo?: string;
  onChange: (change: Partial<Draft>) => void;
  /** 용어, 뜻, 언어를 바꾼다. AI가 만든 번역은 더는 맞지 않는다. */
  onChangeSource: (change: Partial<Draft>) => void;
  onPreview: () => void;
  onRemove: (term: Term) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const source = draft.sourceLang;
  const target = draft.targetLang;
  // 나간 사람의 언어라도 이미 적힌 번역은 고칠 수 있다.
  const targets = langSchema.options.filter(
    (lang) =>
      lang !== source &&
      (roomLangs.includes(lang) ||
        lang === target ||
        shown?.translations[lang]),
  );
  const current = shown?.translations[target];
  const locked = busy === "saving" || busy === "removing";
  const blank = (text: string, name: string) =>
    tried && !text.trim() ? name + " 입력해 주세요." : undefined;
  const { alias } = draft;
  const owner = people.find((it) => it.participantId === alias?.participantId);
  const filled =
    !!draft.sourceText.trim() && !!(alias ? owner : draft.translation.trim());
  const canPreview = !!draft.sourceText.trim() && !!draft.meaning.trim();
  // 고치는 칸에는 지금 값이 이미 들어 있다. 화면의 값과 달라질 수 있을 때만 따로 보여 준다.
  const showNow = adding || draft.conflicted || draft.moved || draft.fromAi;
  // 뜻을 바꿔도 번역은 저절로 바뀌지 않는다. AI가 새 뜻으로 만든 번역이 전과 같을 때는 알리지 않는다.
  const meaning = draft.meaning.trim();
  const onlyMeaningChanged =
    meaning !== draft.openedMeaning &&
    meaning !== (shown?.meaning ?? "") &&
    !draft.fromAi &&
    draft.translation.trim() === current;
  const defaultTranslation = inRoom && byDefault?.translations[target];
  return (
    <div className={"term-unfold" + (folding ? " folding" : "")}>
      <form
        noValidate
        inert={folding}
        aria-label={adding ? "새 용어" : draft.sourceText + " 고치기"}
        onSubmit={onSubmit}
      >
        {adding && (
          <>
            <Choice
              label="종류"
              name="term_kind"
              options={[
                { value: "term", text: "용어" },
                { value: "alias", text: "팀원 별명" },
              ]}
              value={alias ? "alias" : "term"}
              disabled={locked}
              onChange={(kind) =>
                // 이미 고른 종류를 눌렀을 때 고른 사람을 지우지 않는다.
                (kind === "alias") !== !!alias &&
                onChange({ alias: kind === "alias" ? {} : undefined })
              }
            />
            <div className="term-form-title">
              <b>{alias ? "새 별명" : "새 용어"}</b>
              <LanguageChoice
                label={alias ? "부르는 언어" : "용어 언어"}
                name="term_lang"
                langs={roomLangs}
                value={source}
                disabled={locked}
                onChange={(sourceLang) => {
                  // 이미 고른 언어를 눌렀을 때 AI가 만든 번역을 지우지 않는다.
                  if (sourceLang !== source)
                    onChangeSource({
                      sourceLang,
                      targetLang:
                        sourceLang === target ? targetOf(sourceLang) : target,
                      seen: undefined,
                    });
                }}
              />
            </div>
            <Field
              label={languages[source] + (alias ? " 별명" : " 용어")}
              name="source_text"
              error={blank(
                draft.sourceText,
                languages[source] + (alias ? " 별명을" : " 용어를"),
              )}
              required
              maxLength={100}
              placeholder={alias ? undefined : examples[source]}
              value={draft.sourceText}
              readOnly={locked}
              onChange={(event) =>
                onChangeSource({
                  sourceText: event.target.value,
                  seen: undefined,
                })
              }
            />
          </>
        )}
        {alias ? (
          <AliasOwner
            people={people}
            owner={owner}
            current={adding ? undefined : current}
            tried={tried}
            disabled={locked}
            onChange={(participantId) => onChange({ alias: { participantId } })}
          />
        ) : (
          <>
            <Field
              label="뜻"
              name="meaning"
              maxLength={200}
              placeholder="예: 창문이 많은 2층 건물"
              value={draft.meaning}
              readOnly={locked}
              onChange={(event) =>
                onChangeSource({ meaning: event.target.value })
              }
            />
            {targets.length > 1 && (
              <div className="term-form-title term-target">
                <b>번역할 언어</b>
                <LanguageChoice
                  label="번역할 언어"
                  name="target_lang"
                  langs={targets}
                  value={target}
                  disabled={locked}
                  onChange={(targetLang) => {
                    if (targetLang === target) return;
                    onChange({
                      targetLang,
                      translation: shown?.translations[targetLang] ?? "",
                      fromAi: false,
                    });
                  }}
                />
              </div>
            )}
            <Field
              label={languages[target] + " 번역"}
              name="translation"
              error={blank(draft.translation, languages[target] + " 번역을")}
              required
              maxLength={100}
              placeholder={examples[target]}
              value={draft.translation}
              readOnly={locked}
              onChange={(event) =>
                onChange({
                  translation: event.target.value,
                  fromAi: false,
                  // 적는 사이 다른 사람이 고치면 목록이 바뀐다. 적기 시작할 때 본 번역과 비교해야 덮어쓰지 않는다.
                  seen: shown ?? { translations: {}, meaning: null },
                })
              }
            >
              <button
                type="button"
                className="term-make"
                disabled={!!busy}
                aria-disabled={!canPreview}
                onClick={(event) => {
                  if (canPreview) return onPreview();
                  // 번역은 용어와 뜻을 보고 만든다. 비어 있는 칸을 먼저 적게 한다.
                  const { elements } = event.currentTarget.form!;
                  for (const name of ["source_text", "meaning"]) {
                    const input = elements.namedItem(name);
                    if (
                      input instanceof HTMLInputElement &&
                      !input.value.trim()
                    )
                      return input.focus();
                  }
                }}
              >
                {busy === "previewing"
                  ? "만드는 중"
                  : previewFailed
                    ? "다시 시도"
                    : "번역 만들기"}
              </button>
            </Field>
            {isGameChosen(game) && (
              <div className="term-scope">
                <span>쓰는 곳</span>
                <Choice
                  label="쓰는 곳"
                  name="term_scope"
                  options={[
                    { value: "all", text: "모두" },
                    { value: "game", text: gameName(game) },
                  ]}
                  value={allGames ? "all" : "game"}
                  disabled={locked}
                  onChange={(scope) => onChange({ allGames: scope === "all" })}
                />
              </div>
            )}
          </>
        )}
        {showNow && current && <p>지금 번역: {current}</p>}
        {showNow && shown?.meaning && <p>지금 뜻: {shown.meaning}</p>}
        {!alias && onlyMeaningChanged && (
          <p>
            {languages[target]} 번역은 그대로예요. 바꾸려면 다시 만들거나 직접
            고쳐 주세요.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {movedTo && (
          <p role="alert">
            {`방의 게임이 ${gameName(movedTo)}로 바뀌었어요. 쓰는 곳을 확인하고 저장해 주세요.`}
          </p>
        )}
        <div className="term-form-actions">
          {defaultTranslation && (
            <span title={defaultTranslation}>
              기본<i> 번역</i> {defaultTranslation}
            </span>
          )}
          {inRoom && (
            <button
              type="button"
              className="term-remove"
              aria-label={
                inRoom.sourceText + (byDefault ? " 되돌리기" : " 삭제")
              }
              // 번역을 만드는 동안 지우면, 지우기 전 번역이 뒤늦게 와서 저장이 거절된다.
              disabled={!!busy}
              onClick={() => onRemove(inRoom)}
            >
              {byDefault ? "되돌리기" : "삭제"}
            </button>
          )}
          <button
            type="button"
            className="term-cancel"
            disabled={locked}
            onClick={onCancel}
          >
            취소
          </button>
          <button
            type="submit"
            className="term-save"
            disabled={!!busy || !loaded}
            aria-disabled={!filled}
          >
            {busy === "saving" ? "저장 중" : "저장"}
          </button>
        </div>
      </form>
    </div>
  );
}

type Person = { participantId: string; number: number; nickname: string };

/** 별명을 누구에게 붙일지 지금 방에 있는 사람 중에서 고른다. */
function AliasOwner({
  people,
  owner,
  current,
  tried,
  disabled,
  onChange,
}: {
  people: readonly Person[];
  owner?: Person;
  /** 고치기 전에 이 별명으로 부르던 사람의 닉네임 */
  current?: string;
  tried: boolean;
  disabled: boolean;
  onChange: (participantId: string) => void;
}) {
  return (
    <div className="term-owner">
      <b>누구의 별명</b>
      <Choice
        label="누구의 별명"
        name="alias_owner"
        options={people.map((it) => ({
          value: it.participantId,
          // 닉네임이 같은 사람이 있으면 방 번호로 가린다.
          text: people.some(
            (other) => other !== it && other.nickname === it.nickname,
          )
            ? `${it.number}번 ${it.nickname}`
            : it.nickname,
        }))}
        value={owner?.participantId ?? ""}
        disabled={disabled}
        onChange={onChange}
      />
      {owner ? (
        <p>
          통역에서 쓰는 이름: {owner.nickname}. 음성 명령에서도 이 별명을
          알아들어요.
        </p>
      ) : tried ? (
        <p className="term-error">누구인지 골라 주세요.</p>
      ) : (
        current && <p>지금은 {current}의 별명이에요.</p>
      )}
    </div>
  );
}

function Field({
  label,
  error,
  children,
  ...input
}: {
  label: string;
  error?: string;
  children?: ReactNode;
} & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="term-field">
      <label htmlFor={id}>{label}</label>
      <input
        {...input}
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? id + "-error" : undefined}
      />
      {children}
      {error && (
        <p className="term-error" id={id + "-error"}>
          {error}
        </p>
      )}
    </div>
  );
}
