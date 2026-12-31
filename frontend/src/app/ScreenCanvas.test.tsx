import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screens } from "./screens";
import { ScreenCanvas } from "./ScreenCanvas";
import {
  clampScale,
  computeCanvasLayout,
  hasCanvasReturnFlag,
  loadCanvasState,
  selectLiveCardIds,
  setCanvasReturnFlag,
  zoomAtPoint,
} from "./screenCanvasLayout";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("ScreenCanvas 레이아웃과 카메라 계산", () => {
  it("화면을 그룹별 그리드로 배치하고 전체 개수를 유지한다", () => {
    const layout = computeCanvasLayout(screens);
    expect(layout.cards).toHaveLength(screens.length);
    expect(layout.groups.length).toBeGreaterThan(1);
    expect(layout.width).toBeGreaterThan(1280);
    expect(layout.height).toBeGreaterThan(800);
  });

  it("커서 위치 기준으로 확대·축소할 때 커서 아래 월드 좌표가 고정된다", () => {
    const initial = { x: 40, y: 20, scale: 0.25 };
    const sx = 500;
    const sy = 300;
    const worldBeforeX = (sx - initial.x) / initial.scale;
    const worldBeforeY = (sy - initial.y) / initial.scale;

    const zoomed = zoomAtPoint(initial, 0.5, sx, sy);
    expect(zoomed.scale).toBe(0.5);
    expect((sx - zoomed.x) / zoomed.scale).toBeCloseTo(worldBeforeX, 5);
    expect((sy - zoomed.y) / zoomed.scale).toBeCloseTo(worldBeforeY, 5);
  });

  it("배율이 최소·최대 한계를 넘지 않도록 제한한다", () => {
    expect(clampScale(0.01)).toBe(0.08);
    expect(clampScale(5)).toBe(1.5);
    expect(clampScale(0.4)).toBe(0.4);
  });

  it("뷰포트에 보이는 카드 중 최대 개수까지만 실시간 렌더링 대상으로 고른다", () => {
    const layout = computeCanvasLayout(screens);
    const live = selectLiveCardIds(
      layout.cards,
      { x: 0, y: 0, scale: 0.08 },
      1440,
      900,
      10,
    );
    expect(live.size).toBe(10);
  });
});

describe("ScreenCanvas 화면 동작", () => {
  it("검색과 확대·축소, 카드 선택 막대가 동작한다", () => {
    render(
      <MemoryRouter initialEntries={["/dev/canvas"]}>
        <ScreenCanvas />
      </MemoryRouter>,
    );

    const search = screen.getByLabelText("화면 검색");
    fireEvent.change(search, { target: { value: "11.09" } });
    expect(screen.getByText("차단 목록")).toBeTruthy();

    fireEvent.click(screen.getByText("차단 목록"));
    expect(screen.getByLabelText("선택된 화면")).toBeTruthy();
    expect(screen.getByText("실제 화면 열기 ↗")).toBeTruthy();

    const zoomPct = screen.getByLabelText("기본 배율로 재설정");
    expect(zoomPct.textContent).toBe("24%");
    fireEvent.click(screen.getByLabelText("확대"));
    expect(zoomPct.textContent).toBe("30%");
    fireEvent.click(zoomPct);
    expect(zoomPct.textContent).toBe("24%");
  });

  it("단순 클릭에서는 포인터를 캡처하지 않고 4px 넘게 드래그할 때 한 번만 캡처한다", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/dev/canvas"]}>
        <ScreenCanvas />
      </MemoryRouter>,
    );
    const stage = container.querySelector(".dev-canvas-stage") as HTMLElement;
    const capture = vi.fn();
    const release = vi.fn();
    stage.setPointerCapture = capture;
    stage.releasePointerCapture = release;
    stage.hasPointerCapture = () => capture.mock.calls.length > 0;

    fireEvent.pointerDown(stage, {
      button: 0,
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 103, clientY: 102 });
    expect(capture).not.toHaveBeenCalled();

    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 120, clientY: 115 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 140, clientY: 130 });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(1);

    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 140, clientY: 130 });
    expect(release).toHaveBeenCalledWith(1);
  });

  it("캔버스 위치·선택 상태를 저장하고 다시 열 때 복원하며, 화면 열기 시 복귀 플래그를 켠다", () => {
    const first = render(
      <MemoryRouter initialEntries={["/dev/canvas"]}>
        <ScreenCanvas />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByLabelText("확대"));
    const search = screen.getByLabelText("화면 검색");
    fireEvent.change(search, { target: { value: "11.09" } });
    fireEvent.click(screen.getByText("차단 목록"));
    fireEvent.click(screen.getByText("실제 화면 열기 ↗"));
    expect(hasCanvasReturnFlag()).toBe(true);
    expect(loadCanvasState()?.camera.scale).toBeCloseTo(0.3, 5);
    first.unmount();

    // 캔버스로 돌아오면 복귀 플래그는 꺼지고 이전 배율·검색·선택이 복원된다.
    setCanvasReturnFlag(true);
    render(
      <MemoryRouter initialEntries={["/dev/canvas"]}>
        <ScreenCanvas />
      </MemoryRouter>,
    );
    expect(hasCanvasReturnFlag()).toBe(false);
    expect(screen.getByLabelText("기본 배율로 재설정").textContent).toBe("30%");
    expect(screen.getByLabelText("선택된 화면")).toBeTruthy();
  });
});
