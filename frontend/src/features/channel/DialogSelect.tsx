import { Check, ChevronDown } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import "./dialogSelect.css";

export function DialogSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; text: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const selected = Math.max(
    0,
    options.findIndex((item) => item.value === value),
  );
  const [cursor, setCursor] = useState<number | null>(null);
  const active = cursor === null ? null : Math.min(cursor, options.length - 1);
  const open = active !== null;

  // 모달 안에서 더 여유 있는 방향으로 펼친다. 긴 목록은 자체 스크롤한다.
  useLayoutEffect(() => {
    const button = trigger.current;
    const list = menu.current;
    const dialog = button?.closest("dialog");
    if (!open || !button || !list || !dialog) return;
    const position = () => {
      const rect = button.getBoundingClientRect();
      const box = dialog.getBoundingClientRect();
      const above = rect.top - Math.max(box.top, 0) - 16;
      const below = Math.min(box.bottom, window.innerHeight) - rect.bottom - 16;
      const up = below < list.scrollHeight + 2 && above > below;
      list.dataset.side = up ? "up" : "down";
      list.style.maxHeight =
        Math.max(0, Math.min(260, up ? above : below)) + "px";
    };
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !button.parentElement?.contains(e.target))
        setCursor(null);
    };
    position();
    const resize =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(position)
        : null;
    resize?.observe(dialog);
    resize?.observe(button);
    dialog.addEventListener("scroll", position);
    window.addEventListener("resize", position);
    document.addEventListener("pointerdown", outside);
    return () => {
      resize?.disconnect();
      dialog.removeEventListener("scroll", position);
      window.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open, options.length]);
  useLayoutEffect(() => {
    if (active === null) return;
    const list = menu.current;
    const item = list?.children[active];
    if (!list || !(item instanceof HTMLElement)) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    else if (
      item.offsetTop + item.offsetHeight >
      list.scrollTop + list.clientHeight
    )
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }, [active]);
  function choose(index: number) {
    onChange(options[index].value);
    setCursor(null);
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div className="room-wide dialog-select">
      <label id={id + "-label"} htmlFor={id}>
        {label}
      </label>
      <button
        type="button"
        ref={trigger}
        id={id}
        role="combobox"
        aria-labelledby={id + "-label"}
        aria-expanded={open}
        aria-controls={open ? id + "-list" : undefined}
        aria-haspopup="listbox"
        aria-activedescendant={open ? id + "-" + active : undefined}
        onClick={() => setCursor(open ? null : selected)}
        onBlur={() => setCursor(null)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.preventDefault();
            setCursor(null);
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setCursor(
              active === null
                ? selected
                : Math.max(
                    0,
                    Math.min(
                      options.length - 1,
                      active + (e.key === "ArrowDown" ? 1 : -1),
                    ),
                  ),
            );
          } else if (open && (e.key === "Home" || e.key === "End")) {
            e.preventDefault();
            setCursor(e.key === "Home" ? 0 : options.length - 1);
          } else if (active !== null && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            choose(active);
          }
        }}
      >
        <span>{options[selected].text}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={id + "-list"}
          role="listbox"
          aria-labelledby={id + "-label"}
          ref={menu}
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((option, i) => (
            <li
              key={option.value}
              id={id + "-" + i}
              role="option"
              aria-selected={i === selected}
              data-active={i === active}
              onClick={() => choose(i)}
            >
              <span>{option.text}</span>
              {i === selected && <Check size={16} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
