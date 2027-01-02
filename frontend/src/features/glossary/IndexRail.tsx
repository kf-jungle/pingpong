import { useDisplay } from "../../shared/display/language";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
} from "react";

export type RailGroup = {
  id: string;
  name: string;
  label: string;
  letters: string[];
};
type Stop = { id: string; top: number };

// 목록 위에 붙어 있는 묶음 제목의 높이. 건너뛴 자리가 제목에 가리지 않게 한다. roomGlossary.css와 같은 값이다.
export const headingHeight = 44;

/** 연락처처럼 첫 글자로 건너뛴다. 지금 보고 있는 묶음의 글자만 펴 둔다. */
export function IndexRail({
  list,
  groups,
}: {
  list: RefObject<HTMLDivElement | null>;
  /** 내용이 바뀔 때만 새 배열을 준다. */
  groups: RailGroup[];
}) {
  const { t } = useDisplay();
  const [at, setAt] = useState(() => {
    const first = groups.find(({ letters }) => letters.length) ?? groups[0];
    return [first.id, ...first.letters.slice(0, 1)].join(":");
  });
  const [open, setOpen] = useState(groupOf(at));
  // 끄는 동안 묶음을 펴거나 접으면 손가락 밑의 글자가 움직인다. 놓을 때 바꾼다.
  const dragging = useRef(false);
  // 목록 끝에서는 여러 글자가 같은 자리에 멈춘다. 고른 글자를 스크롤 위치로 다시 고르지 않게 한다.
  const heldTop = useRef<number | null>(null);

  useEffect(() => {
    const scrolled = list.current;
    if (!scrolled) return;
    const mark = () => {
      const { scrollTop } = scrolled;
      if (heldTop.current !== null && Math.abs(heldTop.current - scrollTop) < 1)
        return;
      heldTop.current = null;
      const stops = stopsIn(scrolled);
      const passed = stops.filter(({ top }) => top <= scrollTop + 2).length;
      if (!stops.length) return;
      const id = firstLetter(stops, Math.max(passed, 1) - 1);
      setAt(id);
      setOpen(groupOf(id));
    };
    // 용어가 늘거나 줄면 같은 자리에 다른 글자가 온다.
    heldTop.current = null;
    const frame = requestAnimationFrame(mark);
    scrolled.addEventListener("scroll", mark, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scrolled.removeEventListener("scroll", mark);
    };
  }, [groups, list]);

  function jump(id: string) {
    if (!list.current) return;
    const stops = stopsIn(list.current);
    const index = stops.findIndex((stop) => stop.id === id);
    if (index < 0) return;
    heldTop.current = scrollTo(list.current, stops[index].top);
    const to = firstLetter(stops, index);
    setAt(to);
    if (!dragging.current) setOpen(groupOf(to));
  }

  function drag(event: PointerEvent<HTMLElement>) {
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[data-stop]"),
    ].filter(
      (button) =>
        button.offsetHeight && getComputedStyle(button).visibility !== "hidden",
    );
    const under =
      buttons.find(
        (button) => event.clientY <= button.getBoundingClientRect().bottom,
      ) ?? buttons.at(-1);
    if (under?.dataset.stop) jump(under.dataset.stop);
  }

  function release() {
    if (!dragging.current) return;
    dragging.current = false;
    setOpen(groupOf(at));
  }

  return (
    <nav
      className="term-rail"
      aria-label={t("첫 글자로 건너뛰기")}
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current) drag(event);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {groups.map(({ id, name, label, letters }) => (
        <div key={id} className="term-rail-group">
          <button
            type="button"
            data-stop={id}
            aria-label={t(label) + " " + t("용어로")}
            aria-current={groupOf(at) === id || undefined}
            onClick={() => jump(id)}
          >
            {name}
          </button>
          <div
            className={"term-rail-letters" + (open === id ? " open" : "")}
            style={{ "--letters": letters.length } as CSSProperties}
          >
            <div>
              {letters.map((letter) => {
                const stop = id + ":" + letter;
                return (
                  <button
                    key={stop}
                    type="button"
                    data-stop={stop}
                    aria-label={
                      t(label) +
                      " " +
                      t("용어") +
                      " " +
                      (letter === "#" ? t("숫자") : letter) +
                      t("부터")
                    }
                    aria-current={at === stop || undefined}
                    onClick={() => jump(stop)}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ))}
    </nav>
  );
}

const groupOf = (id: string) => id.split(":")[0];

/** 목록 끝이면 덜 움직인다. 실제로 멈춘 자리를 돌려준다. */
function scrollTo(list: HTMLElement, top: number) {
  list.scrollTop = top;
  return list.scrollTop;
}

/** 목록에서 묶음이 시작하는 자리와, 그 안에서 첫 글자가 바뀌는 자리 */
function stopsIn(list: HTMLElement): Stop[] {
  const stops: Stop[] = [];
  list.querySelectorAll<HTMLElement>("[data-group]").forEach((group, index) => {
    const id = group.dataset.group!;
    const seen = new Set<string>();
    stops.push({ id, top: index ? group.offsetTop : 0 });
    group.querySelectorAll<HTMLElement>("[data-letter]").forEach((item) => {
      const letter = item.dataset.letter!;
      if (seen.has(letter)) return;
      seen.add(letter);
      stops.push({
        id: id + ":" + letter,
        top: item.offsetTop - headingHeight,
      });
    });
  });
  return stops;
}

/** 묶음의 맨 앞이면 그 묶음의 첫 글자를 고른다. 묶음이 비었으면 다음 묶음으로 넘어간다. */
function firstLetter(stops: Stop[], index: number) {
  const next = stops.slice(index).find(({ id }) => id.includes(":"));
  return (next ?? stops[index]).id;
}
