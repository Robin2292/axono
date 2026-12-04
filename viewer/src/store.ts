// 小型外部状态：路由（视图、浮窗、模式，记在地址 # 后面并进浏览器历史）和悬停联动
import { useSyncExternalStore } from "react";
import { navAction, routeFromHash, routeHash, routeKey, type Route } from "./logic";

export type { Pop, Route } from "./logic";

function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      if (next === value) return;
      value = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

// ---------- 路由 ----------
const routeStore = createStore<Route>(routeFromHash(location.hash));
export const useRoute = () => useSyncExternalStore(routeStore.subscribe, routeStore.get);
export const getRoute = routeStore.get;

/** 本页推进历史的状态：返回类操作如果正好退到上一条，就走浏览器返回，和手势保持同一条路径 */
const trail: string[] = [routeKey(routeStore.get())];
let trailAt = 0;
history.replaceState({ at: 0 }, "", routeHash(routeStore.get()));

export function navigate(patch: Partial<Route>, opts: { push?: boolean } = {}) {
  const next = { ...routeStore.get(), ...patch };
  const key = routeKey(next);
  switch (navAction(trail, trailAt, key, opts.push !== false)) {
    case "none":
      return;
    case "back":
      history.back();
      return;
    case "replace":
      history.replaceState({ at: trailAt }, "", routeHash(next));
      trail[trailAt] = key;
      break;
    case "push":
      history.pushState({ at: trailAt + 1 }, "", routeHash(next));
      trail.length = trailAt + 1;
      trail.push(key);
      trailAt++;
  }
  routeStore.set(next);
}
window.addEventListener("popstate", (ev) => {
  if (ev.state && typeof ev.state.at === "number") trailAt = ev.state.at;
  routeStore.set(routeFromHash(location.hash));
});

// ---------- 悬停联动 ----------
export interface Hover {
  /** 悬停的部件或连线 */
  id: string;
  /** 一起高亮的部件和连线 id */
  related: Set<string>;
}
const hoverStore = createStore<Hover | null>(null);
export const setHover = hoverStore.set;
/**
 * 每个节点 / 连线只订阅"自己是否高亮"：悬停时只有相关的几个元素重渲染。
 * "其余淡出"由容器上的 focusing 类实现（见 useFocusingClass），不经过 React，上千个节点也不卡
 */
export function useHoverState(id: string): "" | "hl" {
  return useSyncExternalStore(hoverStore.subscribe, () => {
    const h = hoverStore.get();
    return h && (h.id === id || h.related.has(id)) ? "hl" : "";
  });
}
export const useHover = () => useSyncExternalStore(hoverStore.subscribe, hoverStore.get);
/** 悬停时给画布容器加 focusing 类（直接改 DOM） */
export function subscribeFocusing(el: () => HTMLElement | null): () => void {
  const apply = () => el()?.classList.toggle("focusing", hoverStore.get() !== null);
  apply();
  return hoverStore.subscribe(apply);
}
