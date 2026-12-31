import { create } from "zustand";

/** 화면을 옮길 때마다 메뉴를 새로 그리므로 접은 카테고리는 화면 밖에 둔다. */
export const useCategoryFolds = create<{ folded: string[] }>(() => ({
  folded: [],
}));

export const toggleCategory = (categoryId: string) =>
  useCategoryFolds.setState(({ folded }) => ({
    folded: folded.includes(categoryId)
      ? folded.filter((id) => id !== categoryId)
      : [...folded, categoryId],
  }));
