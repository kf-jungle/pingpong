import { useDisplay } from "../../shared/display/language";
import { Check, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { RoomAvatar } from "../room/RoomAvatar";
import { typed } from "./termList";

export type Person = {
  participantId: string;
  number: number;
  nickname: string;
};

/** 별명을 누구에게 붙일지 지금 방에 있는 사람 중에서 찾아 고른다. */
export function AliasOwner({
  people,
  owner,
  tried,
  disabled,
  onChange,
}: {
  people: readonly Person[];
  owner?: Person;
  tried: boolean;
  disabled: boolean;
  onChange: (participantId: string) => void;
}) {
  const { t } = useDisplay();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  /** 찾는 말. 목록을 닫았으면 없다. */
  const [query, setQuery] = useState<string>();
  const [cursor, setCursor] = useState(-1);
  const open = query !== undefined && !disabled;
  // 닉네임이 같은 사람이 있으면 방 번호로 가린다.
  const nameOf = (person: Person) =>
    people.some((it) => it !== person && it.nickname === person.nickname)
      ? `${person.number}번 ${person.nickname}`
      : person.nickname;
  const found = people.filter((it) =>
    typed(nameOf(it)).includes(typed(query ?? "")),
  );
  const active =
    cursor < 0 ? undefined : found[Math.min(cursor, found.length - 1)];

  function search(text: string) {
    // 저장하는 중에 누른 것을 기억했다가, 저장이 거절된 뒤에 목록을 펼치지 않게 한다.
    if (disabled) return;
    setQuery(text);
    // 글자를 적었으면 엔터로 맨 위의 사람을 고른다. 적지 않았으면 아무도 고르지 않는다.
    setCursor(text.trim() ? 0 : -1);
  }
  function choose(person: Person) {
    onChange(person.participantId);
    setQuery(undefined);
  }

  // 초점을 잃을 때 닫으면, 저장이나 취소를 누르는 도중에 목록이 접히며 버튼이 손가락 밑에서 달아난다.
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (event.target instanceof Node && !box.current?.contains(event.target))
        setQuery(undefined);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);
  useEffect(() => {
    if (!open || cursor < 0) return;
    const item = list.current?.children[cursor];
    if (!list.current || !(item instanceof HTMLElement)) return;
    const { offsetTop: top, offsetHeight: height } = item;
    const { scrollTop, clientHeight } = list.current;
    if (top < scrollTop) list.current.scrollTop = top;
    else if (top + height > scrollTop + clientHeight)
      list.current.scrollTop = top + height - clientHeight;
  }, [open, cursor]);

  const error = tried && !owner;
  return (
    <div className="term-owner">
      <label htmlFor={id}>{t("누구의 별명")}</label>
      <div className="term-owner-box" ref={box}>
        {owner && !open ? (
          <RoomAvatar nickname={owner.nickname} />
        ) : (
          <Search size={16} aria-hidden="true" />
        )}
        <input
          id={id}
          name="alias_owner"
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? id + "-list" : undefined}
          aria-activedescendant={
            open && active ? id + "-" + active.participantId : undefined
          }
          aria-invalid={error}
          aria-describedby={error ? id + "-error" : undefined}
          maxLength={100}
          placeholder={owner ? nameOf(owner) : t("닉네임으로 찾기")}
          value={query ?? (owner ? nameOf(owner) : "")}
          readOnly={disabled}
          onClick={() => !open && search("")}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => {
            // 한글을 조합하는 중의 엔터는 글자를 끝내는 키다.
            if (event.nativeEvent.isComposing) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) return search("");
              const step = event.key === "ArrowDown" ? 1 : -1;
              setCursor(Math.max(0, Math.min(found.length - 1, cursor + step)));
            } else if (!open) return;
            else if (event.key === "Tab") setQuery(undefined);
            else if (event.key === "Escape") {
              // 용어집 창까지 닫히지 않게 한다.
              event.preventDefault();
              setQuery(undefined);
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (active) choose(active);
            }
          }}
        />
        {open && (
          <ul
            ref={list}
            id={id + "-list"}
            role="listbox"
            aria-label={t("누구의 별명")}
            // 찾는 동안 목록이 줄어도 아래 버튼이 오르내리지 않게 처음 높이를 지킨다.
            style={{ "--people": Math.min(people.length, 5) } as CSSProperties}
            onMouseDown={(event) => event.preventDefault()}
          >
            {found.map((person) => (
              <li
                key={person.participantId}
                id={id + "-" + person.participantId}
                role="option"
                aria-selected={person === owner}
                data-active={person === active || undefined}
                onClick={() => choose(person)}
              >
                <RoomAvatar nickname={person.nickname} />
                <span>{nameOf(person)}</span>
                {person === owner && <Check size={16} aria-hidden="true" />}
              </li>
            ))}
          </ul>
        )}
        {open && !found.length && (
          <p role="status">{t("찾는 사람이 없어요.")}</p>
        )}
      </div>
      {error ? (
        <p className="term-error" id={id + "-error"}>
          {t("누구인지 골라 주세요.")}
        </p>
      ) : (
        owner && (
          <p>
            {t("통역에서 쓰는 이름:")} {owner.nickname}
            {t(". 음성 명령에서도 이 별명을 알아들어요.")}
          </p>
        )
      )}
    </div>
  );
}
