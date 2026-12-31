import { create } from "zustand";

/** 화면을 옮길 때마다 메뉴를 새로 그리므로 펼친 상태는 화면 밖에 둔다. */
export const useServerTree = create<{
  /** undefined는 아직 고르지 않은 상태, null은 모두 접은 상태다. */
  open: string | null | undefined;
  folded: string[];
}>(() => ({ open: undefined, folded: [] }));

export const openServer = (serverId: string | null) =>
  useServerTree.setState({ open: serverId });

export const toggleCategory = (categoryId: string) =>
  useServerTree.setState(({ folded }) => ({
    folded: folded.includes(categoryId)
      ? folded.filter((id) => id !== categoryId)
      : [...folded, categoryId],
  }));
