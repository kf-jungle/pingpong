import { useLayoutEffect } from "react";
import { useDisplay } from "../../shared/display/language";
import type { useSlashList } from "./slashCommands";
import "./slashList.css";

/** `/` 명령 목록. 초점은 입력창에 둔 채 방향키로 고른다. */
export function SlashList({
  id,
  lang,
  items,
  active,
  choose,
}: ReturnType<typeof useSlashList>["popup"]) {
  const { t } = useDisplay();
  useLayoutEffect(() => {
    document
      .getElementById(`${id}-${active}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [id, active, items]);
  if (!items.length) return null;
  return (
    <div
      className="slash-list"
      id={id}
      role="group"
      aria-label={t("쓸 수 있는 명령")}
    >
      {items.map((item, i) => (
        <button
          type="button"
          key={item.names[lang]}
          id={`${id}-${i}`}
          data-active={active === i}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(item)}
        >
          <b>/{item.names[lang]}</b> <span>{item.usage?.[lang]}</span>
        </button>
      ))}
    </div>
  );
}
