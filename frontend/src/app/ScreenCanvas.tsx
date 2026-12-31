import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router";
import { screens, type ScreenId } from "./screens";
import { views } from "./views";
import {
  DEFAULT_SCALE,
  FRAME_H,
  FRAME_W,
  clampScale,
  computeCanvasLayout,
  loadCanvasState,
  saveCanvasState,
  selectLiveCardIds,
  setCanvasReturnFlag,
  zoomAtPoint,
  type Camera,
  type CanvasKind,
  type CardPlacement,
  type ScreenMeta,
} from "./screenCanvasLayout";
import "./ScreenCanvas.css";

class FrameErrorBoundary extends Component<
  { id: string; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="dev-canvas-fallback">
          미리보기를 그리지 못했어요 ({this.props.id})
        </div>
      );
    }
    return this.props.children;
  }
}

function LivePreview({ screen }: { screen: ScreenMeta }) {
  const View = views[screen.id];
  return (
    <FrameErrorBoundary id={screen.id}>
      <Suspense
        fallback={<div className="dev-canvas-fallback">불러오는 중…</div>}
      >
        <div
          className={screen.classes}
          data-screen={screen.base}
          data-edge="none"
          data-bt="fill"
          data-tex="-"
          data-ls="card"
          data-fd="fill"
          data-fl="top"
          data-ph="left"
        >
          <View />
        </div>
      </Suspense>
    </FrameErrorBoundary>
  );
}

export function ScreenCanvas() {
  const navigate = useNavigate();
  const stageRef = useRef<HTMLDivElement>(null);
  const initialState = useMemo(() => loadCanvasState(), []);
  const [filter, setFilter] = useState(initialState?.filter ?? "");
  const [kind, setKind] = useState<CanvasKind>(initialState?.kind ?? "전체");
  const [selectedId, setSelectedId] = useState<ScreenId | null>(
    initialState?.selectedId ?? null,
  );
  const [camera, setCamera] = useState<Camera>(
    initialState?.camera ?? {
      x: 24,
      y: 16,
      scale: DEFAULT_SCALE,
    },
  );
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });
  const [dragging, setDragging] = useState(false);

  const openScreen = useCallback(
    (id: ScreenId) => {
      setCanvasReturnFlag(true);
      void navigate("/screens/" + id);
    },
    [navigate],
  );

  useEffect(() => {
    setCanvasReturnFlag(false);
  }, []);

  useEffect(() => {
    saveCanvasState({ camera, selectedId, filter, kind });
  }, [camera, selectedId, filter, kind]);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    document.title = "화면 캔버스 · PingPong";
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      setViewport({
        width: el.clientWidth || 1280,
        height: el.clientHeight || 800,
      });
    };
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const query = filter.trim().toLowerCase();
  const filteredScreens = useMemo(
    () =>
      screens.filter(
        (s) =>
          (kind === "전체" || (kind === "추가 상태") === s.state) &&
          [s.title, s.id, s.group, s.frame, s.area]
            .join(" ")
            .toLowerCase()
            .includes(query),
      ),
    [kind, query],
  );

  const layout = useMemo(
    () => computeCanvasLayout(filteredScreens),
    [filteredScreens],
  );

  const liveIds = useMemo(
    () =>
      selectLiveCardIds(layout.cards, camera, viewport.width, viewport.height),
    [layout.cards, camera, viewport.width, viewport.height],
  );

  const selectedCard = useMemo(
    () => layout.cards.find((c) => c.screen.id === selectedId) ?? null,
    [layout.cards, selectedId],
  );

  const fitAll = useCallback(() => {
    const pad = 48;
    const scaleX = (viewport.width - pad * 2) / layout.width;
    const scaleY = (viewport.height - pad * 2) / layout.height;
    const scale = clampScale(Math.min(scaleX, scaleY, DEFAULT_SCALE));
    setCamera({
      scale,
      x: Math.max(pad, (viewport.width - layout.width * scale) / 2),
      y: pad,
    });
  }, [layout.height, layout.width, viewport.height, viewport.width]);

  const focusCard = useCallback(
    (card: CardPlacement, targetScale = 0.65) => {
      const scale = clampScale(targetScale);
      setCamera({
        scale,
        x: viewport.width / 2 - (card.x + card.width / 2) * scale,
        y: viewport.height / 2 - (card.y + card.height / 2) * scale,
      });
    },
    [viewport.height, viewport.width],
  );

  const focusGroup = useCallback(
    (groupName: string) => {
      const target = layout.groups.find((g) => g.group === groupName);
      if (!target) return;
      const scale = Math.max(camera.scale, DEFAULT_SCALE);
      setCamera({
        scale,
        x: 32 - target.x * scale,
        y: 24 - target.y * scale,
      });
    },
    [camera.scale, layout.groups],
  );

  // 브라우저 기본 확대·스크롤을 막고 커서 위치 기준으로 확대/축소한다.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const rect = el!.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        setCamera((prev) => ({
          ...prev,
          x: prev.x - (e.deltaX || e.deltaY),
        }));
        return;
      }
      const factor = Math.exp(-e.deltaY * 0.0018);
      setCamera((prev) => zoomAtPoint(prev, prev.scale * factor, sx, sy));
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        e.target instanceof Element &&
        e.target.closest("input,textarea,select,[contenteditable=true]")
      ) {
        return;
      }
      if (e.key === "Escape") {
        setSelectedId(null);
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setCamera((prev) =>
          zoomAtPoint(
            prev,
            prev.scale * 1.25,
            viewport.width / 2,
            viewport.height / 2,
          ),
        );
      } else if (e.key === "-") {
        e.preventDefault();
        setCamera((prev) =>
          zoomAtPoint(
            prev,
            prev.scale / 1.25,
            viewport.width / 2,
            viewport.height / 2,
          ),
        );
      } else if (e.key === "0") {
        e.preventDefault();
        fitAll();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fitAll, viewport.height, viewport.width]);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.button !== 1) return;
    if ((e.target as Element).closest("a, button, input, select")) return;
    // 누르는 즉시 포인터를 캡처하면 카드 클릭·더블클릭이 바깥 스테이지로 가로채이므로 드래그 판정 후 캡처한다.
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: camera.x,
      originY: camera.y,
      moved: false,
    };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dx) <= 4 && Math.abs(dy) <= 4) return;
      drag.moved = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDragging(true);
    }
    setCamera((prev) => ({
      ...prev,
      x: drag.originX + dx,
      y: drag.originY + dy,
    }));
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const moved = drag.moved;
    dragRef.current = null;
    setDragging(false);
    if (!moved && !(e.target as Element).closest(".dev-canvas-card")) {
      setSelectedId(null);
    }
  }

  return (
    <div className="dev-canvas-shell">
      <header className="dev-canvas-bar">
        <nav className="dev-canvas-nav">
          <Link to="/">
            <img src="/pingpong.svg" width={26} alt="PingPong" />
            메인
          </Link>
          <Link to="/dev/screens">화면 목록</Link>
          <Link to="/dev/canvas" aria-current="page">
            캔버스 보기
          </Link>
          <Link to="/dev/api">API 연동표</Link>
          <Link to="/dev/speech">통역 시연</Link>
        </nav>

        <div className="dev-canvas-controls">
          <input
            type="search"
            aria-label="화면 검색"
            placeholder="화면 이름, ID, Figma 번호"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <div className="dev-canvas-kinds" role="group" aria-label="화면 구분">
            {(["전체", "기본 화면", "추가 상태"] as const).map((label) => (
              <button
                key={label}
                type="button"
                aria-pressed={kind === label}
                onClick={() => setKind(label)}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            aria-label="그룹으로 이동"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) focusGroup(e.target.value);
              e.target.value = "";
            }}
          >
            <option value="">그룹 이동 ({layout.groups.length})</option>
            {layout.groups.map((g) => (
              <option key={g.group} value={g.group}>
                {g.group} ({g.count})
              </option>
            ))}
          </select>
        </div>

        <div className="dev-canvas-zoom">
          <button
            type="button"
            aria-label="축소"
            onClick={() =>
              setCamera((prev) =>
                zoomAtPoint(
                  prev,
                  prev.scale / 1.25,
                  viewport.width / 2,
                  viewport.height / 2,
                ),
              )
            }
          >
            −
          </button>
          <button
            type="button"
            className="dev-canvas-pct"
            aria-label="기본 배율로 재설정"
            onClick={() => setCamera({ x: 24, y: 16, scale: DEFAULT_SCALE })}
          >
            {Math.round(camera.scale * 100)}%
          </button>
          <button
            type="button"
            aria-label="확대"
            onClick={() =>
              setCamera((prev) =>
                zoomAtPoint(
                  prev,
                  prev.scale * 1.25,
                  viewport.width / 2,
                  viewport.height / 2,
                ),
              )
            }
          >
            +
          </button>
          <button type="button" onClick={fitAll}>
            전체 맞추기
          </button>
        </div>
      </header>

      <div
        ref={stageRef}
        className={"dev-canvas-stage" + (dragging ? " dragging" : "")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="dev-canvas-world"
          style={{
            transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
          }}
        >
          {layout.groups.map((g) => (
            <h2
              key={g.group}
              className="dev-canvas-group"
              style={{ left: g.x, top: g.y }}
            >
              {g.group} <span>{g.count}</span>
            </h2>
          ))}

          {layout.cards.map((card) => {
            const { screen } = card;
            const selected = selectedId === screen.id;
            const live = liveIds.has(screen.id);
            return (
              <article
                key={screen.id}
                className={"dev-canvas-card" + (selected ? " selected" : "")}
                style={{ left: card.x, top: card.y, width: FRAME_W }}
                onClick={() => setSelectedId(screen.id)}
                onDoubleClick={() => openScreen(screen.id)}
              >
                <div className="dev-canvas-card-head">
                  <span className="dev-canvas-frame-no">{screen.frame}</span>
                  <strong>{screen.title}</strong>
                  <code>{screen.id}</code>
                </div>
                <div
                  className="dev-canvas-frame"
                  style={{ width: FRAME_W, height: FRAME_H }}
                >
                  {live ? (
                    <LivePreview screen={screen} />
                  ) : (
                    <div className="dev-canvas-placeholder">
                      <span>{screen.frame}</span>
                      <strong>{screen.title}</strong>
                      <small>{screen.group} · 확대하면 실제 화면 표시</small>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <p className="dev-canvas-hint">
          휠로 확대·축소 · 드래그로 이동 · 더블클릭으로 화면 열기 (
          {layout.cards.length}개 표시 · 실시간 {liveIds.size}개)
        </p>

        {selectedCard && (
          <aside className="dev-canvas-selection" aria-label="선택된 화면">
            <span className="dev-canvas-frame-no">
              {selectedCard.screen.frame}
            </span>
            <strong>{selectedCard.screen.title}</strong>
            <code>{selectedCard.screen.id}</code>
            <button type="button" onClick={() => focusCard(selectedCard, 0.7)}>
              확대해서 보기
            </button>
            <Link
              className="dev-canvas-open"
              to={"/screens/" + selectedCard.screen.id}
              onClick={() => setCanvasReturnFlag(true)}
            >
              실제 화면 열기 ↗
            </Link>
            <button
              type="button"
              aria-label="선택 해제"
              onClick={() => setSelectedId(null)}
            >
              ✕
            </button>
          </aside>
        )}
      </div>
    </div>
  );
}
