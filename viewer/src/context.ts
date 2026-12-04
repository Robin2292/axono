// 全局上下文：当前项目的索引和几个共用的小工具
import { createContext, useContext } from "react";
import { MATRIX_TYPE_LABEL } from "../../src/model";
import type { ProjectIndex } from "./data";

export interface App {
  index: ProjectIndex;
  statusLabel: (id?: string) => string;
  typeLabel: (id: string) => string;
  nameOf: (id: string) => string;
  /** 能进入：有视图并且有子部件（只有矩阵的规则部件在浮窗里看矩阵就够了） */
  canEnter: (id: string) => boolean;
}

export const AppContext = createContext<App | null>(null);
export function useApp(): App {
  const a = useContext(AppContext);
  if (!a) throw new Error("AppContext missing");
  return a;
}

export function makeApp(index: ProjectIndex): App {
  return {
    index,
    statusLabel: (id) => (id ? (index.statuses.find((s) => s.id === id)?.label ?? id) : ""),
    typeLabel: (id) => (id === "matrix" ? MATRIX_TYPE_LABEL : (index.linkTypes.find((t) => t.id === id)?.label ?? id)),
    nameOf: (id) => (id === "root" ? index.name : (index.byId.get(id)?.name ?? id)),
    canEnter: (id) => {
      const p = index.byId.get(id);
      return !!p && p.hasView && p.children > 0;
    },
  };
}
