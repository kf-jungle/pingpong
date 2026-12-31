import type { ScreenId } from "./screens";
import { screens } from "./screens";

export const FRAME_W = 1280;
export const FRAME_H = 800;
export const DEFAULT_SCALE = 0.24;
const LABEL_H = 44;
const GAP_X = 96;
const GAP_Y = 120;
const GROUP_H = 72;
const GROUP_GAP = 140;
const COLUMNS = 5;
const MIN_SCALE = 0.08;
const MAX_SCALE = 1.5;
const MAX_LIVE_CARDS = 24;

export type ScreenMeta = (typeof screens)[number];

export interface CardPlacement {
  screen: ScreenMeta;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GroupPlacement {
  group: string;
  x: number;
  y: number;
  count: number;
}

export interface CanvasLayout {
  cards: CardPlacement[];
  groups: GroupPlacement[];
  width: number;
  height: number;
}

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export type CanvasKind = "전체" | "기본 화면" | "추가 상태";

export interface SavedCanvasState {
  camera: Camera;
  selectedId: ScreenId | null;
  filter: string;
  kind: CanvasKind;
}

const CANVAS_STATE_KEY = "pingpong:dev-canvas-state";
const CANVAS_RETURN_KEY = "pingpong:dev-canvas-return";

const validKinds: readonly CanvasKind[] = ["전체", "기본 화면", "추가 상태"];

export function loadCanvasState(): SavedCanvasState | null {
  try {
    const raw = window.sessionStorage.getItem(CANVAS_STATE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    const cam = record.camera as Record<string, unknown> | undefined;
    if (
      !cam ||
      typeof cam.x !== "number" ||
      typeof cam.y !== "number" ||
      typeof cam.scale !== "number" ||
      !Number.isFinite(cam.x) ||
      !Number.isFinite(cam.y) ||
      !Number.isFinite(cam.scale)
    ) {
      return null;
    }
    const kind = validKinds.includes(record.kind as CanvasKind)
      ? (record.kind as CanvasKind)
      : "전체";
    const filter = typeof record.filter === "string" ? record.filter : "";
    const selectedId =
      typeof record.selectedId === "string" &&
      screens.some((s) => s.id === record.selectedId)
        ? (record.selectedId as ScreenId)
        : null;
    return {
      camera: { x: cam.x, y: cam.y, scale: clampScale(cam.scale) },
      selectedId,
      filter,
      kind,
    };
  } catch {
    return null;
  }
}

export function saveCanvasState(state: SavedCanvasState): void {
  try {
    window.sessionStorage.setItem(CANVAS_STATE_KEY, JSON.stringify(state));
  } catch {
    // 저장 공간 제한 등 브라우저 환경 오류는 캔버스 동작을 막지 않는다.
  }
}

export function setCanvasReturnFlag(active: boolean): void {
  try {
    if (active) {
      window.sessionStorage.setItem(CANVAS_RETURN_KEY, "1");
    } else {
      window.sessionStorage.removeItem(CANVAS_RETURN_KEY);
    }
  } catch {
    // 저장소 접근이 막힌 환경에서는 복귀 표시만 생략한다.
  }
}

export function hasCanvasReturnFlag(): boolean {
  try {
    return window.sessionStorage.getItem(CANVAS_RETURN_KEY) === "1";
  } catch {
    return false;
  }
}

export function computeCanvasLayout(
  items: readonly ScreenMeta[],
): CanvasLayout {
  const byGroup = new Map<string, ScreenMeta[]>();
  const sorted = [...items].sort((a, b) => a.frame.localeCompare(b.frame));
  for (const item of sorted) {
    const list = byGroup.get(item.group) ?? [];
    list.push(item);
    byGroup.set(item.group, list);
  }

  const cards: CardPlacement[] = [];
  const groups: GroupPlacement[] = [];
  let cursorY = 48;
  let maxX = 0;

  for (const [group, list] of byGroup) {
    groups.push({ group, x: 48, y: cursorY, count: list.length });
    cursorY += GROUP_H;
    list.forEach((screen, index) => {
      const col = index % COLUMNS;
      const row = Math.floor(index / COLUMNS);
      const x = 48 + col * (FRAME_W + GAP_X);
      const y = cursorY + row * (FRAME_H + LABEL_H + GAP_Y);
      cards.push({ screen, x, y, width: FRAME_W, height: FRAME_H + LABEL_H });
      maxX = Math.max(maxX, x + FRAME_W + 48);
    });
    const rows = Math.ceil(list.length / COLUMNS);
    cursorY += rows * (FRAME_H + LABEL_H + GAP_Y) + GROUP_GAP - GAP_Y;
  }

  return {
    cards,
    groups,
    width: Math.max(maxX, FRAME_W + 96),
    height: Math.max(cursorY + 48, FRAME_H + 160),
  };
}

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function zoomAtPoint(
  camera: Camera,
  nextScale: number,
  screenX: number,
  screenY: number,
): Camera {
  const scale = clampScale(nextScale);
  const worldX = (screenX - camera.x) / camera.scale;
  const worldY = (screenY - camera.y) / camera.scale;
  return {
    scale,
    x: screenX - worldX * scale,
    y: screenY - worldY * scale,
  };
}

export function selectLiveCardIds(
  cards: readonly CardPlacement[],
  camera: Camera,
  viewportW: number,
  viewportH: number,
  maxLive = MAX_LIVE_CARDS,
): Set<ScreenId> {
  // 뷰포트 밖 1프레임 여유 영역까지 미리 포함해 이동 시 깜빡임을 줄인다.
  const marginX = FRAME_W;
  const marginY = FRAME_H;
  const worldLeft = -camera.x / camera.scale - marginX;
  const worldTop = -camera.y / camera.scale - marginY;
  const worldRight = (viewportW - camera.x) / camera.scale + marginX;
  const worldBottom = (viewportH - camera.y) / camera.scale + marginY;

  const centerX = (viewportW / 2 - camera.x) / camera.scale;
  const centerY = (viewportH / 2 - camera.y) / camera.scale;

  const visible: { id: ScreenId; dist: number }[] = [];
  for (const card of cards) {
    if (
      card.x + card.width < worldLeft ||
      card.x > worldRight ||
      card.y + card.height < worldTop ||
      card.y > worldBottom
    ) {
      continue;
    }
    const dx = card.x + card.width / 2 - centerX;
    const dy = card.y + card.height / 2 - centerY;
    visible.push({ id: card.screen.id, dist: dx * dx + dy * dy });
  }
  visible.sort((a, b) => a.dist - b.dist);
  return new Set(visible.slice(0, maxLive).map((item) => item.id));
}
