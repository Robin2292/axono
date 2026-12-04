import { describe, expect, it } from "vitest";
import type { ProjectIndex } from "./data";
import { EMPTY_ROUTE, buildGraph, edgeStatus, effectiveView, fitViewport, navAction, nearestInDirection, needsRedecide, pickLayout, revealViewport, routeFromHash, routeHash, routeKey, peekPlacement, viewList, filterViews, ALL_VIEWS } from "./logic";
import type { IndexPart, ViewJson, ViewLayout } from "./types";

function index(parts: Partial<IndexPart>[]): ProjectIndex {
  const full = parts.map((p) => ({ name: p.id, kind: "thing", kindLabel: "东西", summary: "", children: 0, internalLinks: 0, externalLinks: 0, tags: [], file: "", hash: "", hasView: false, links: [], ...p })) as IndexPart[];
  const byId = new Map(full.map((p) => [p.id, p]));
  const childrenOf = new Map<string, string[]>();
  for (const p of full) {
    const k = p.parent ?? "root";
    childrenOf.set(k, [...(childrenOf.get(k) ?? []), p.id]);
  }
  return { parts: full, byId, childrenOf, top: childrenOf.get("root") ?? [], version: "v", name: "测试", statuses: [], kinds: [], linkTypes: [], files: {}, generator: { name: "axono", version: "0", spec: "0.3" }, spec: "0.3" } as unknown as ProjectIndex;
}

describe("effectiveView", () => {
  it("opens the only top-level part's view at root, but not when it has nothing to show", () => {
    expect(effectiveView(index([{ id: "汽车", hasView: true, children: 3 }]), "root")).toBe("汽车");
    expect(effectiveView(index([{ id: "汽车", hasView: false, children: 0 }]), "root")).toBe("root");
    expect(effectiveView(index([{ id: "a", hasView: true, children: 1 }, { id: "b" }]), "root")).toBe("root");
  });
  it("falls back to root for unknown views", () => {
    expect(effectiveView(index([{ id: "a" }]), "nope")).toBe("root");
    expect(effectiveView(index([{ id: "a" }]), "a")).toBe("a");
  });
});

describe("fitViewport", () => {
  it("centres and caps zoom at 1.6 for small views, with more padding when there are few boxes", () => {
    const v = fitViewport({ width: 200, height: 100 }, 1000, 800, 2);
    expect(v.zoom).toBe(1.6);
    expect(v.x).toBeCloseTo((1000 - 320) / 2);
    const few = fitViewport({ width: 1000, height: 400 }, 1000, 800, 2).zoom;
    const many = fitViewport({ width: 1000, height: 400 }, 1000, 800, 20).zoom;
    expect(few).toBeLessThan(many);
  });
  it("keeps a readable zoom for huge views and starts at the top-left", () => {
    const v = fitViewport({ width: 5000, height: 3000 }, 1000, 800, 50);
    expect(v.zoom).toBe(0.55);
    expect(v).toMatchObject({ x: 24, y: 24 });
  });
});

describe("nearestInDirection", () => {
  const boxes = {
    a: { x: 0, y: 0, width: 100, height: 50 },
    b: { x: 200, y: 0, width: 100, height: 50 },
    c: { x: 200, y: 300, width: 100, height: 50 },
    d: { x: 0, y: 120, width: 100, height: 50 },
  };
  it("picks the closest box in that direction, preferring aligned ones", () => {
    expect(nearestInDirection(boxes, "a", "right")).toBe("b");
    expect(nearestInDirection(boxes, "a", "down")).toBe("d");
    expect(nearestInDirection(boxes, "b", "down")).toBe("c");
    expect(nearestInDirection(boxes, "a", "left")).toBeNull();
    expect(nearestInDirection(boxes, "nope", "left")).toBeNull();
  });
});

describe("edgeStatus / pickLayout", () => {
  it("summarises link statuses", () => {
    expect(edgeStatus([{ status: "v1" }, { status: "later" }])).toBe("v1");
    expect(edgeStatus([{ status: "later" }, { status: "never" }])).toBe("later");
    expect(edgeStatus([{ status: "never" }])).toBe("never");
    expect(edgeStatus([{}])).toBe("v1");
  });
  it("picks the layout direction that fits larger", () => {
    const wide = { width: 2000, height: 300 } as ViewLayout;
    const tall = { width: 400, height: 1500 } as ViewLayout;
    const v = { layout: wide, layouts: { RIGHT: wide, DOWN: tall } } as unknown as ViewJson;
    expect(pickLayout(v, 1400, 800)).toBe(wide);
    expect(pickLayout(v, 400, 900)).toBe(tall);
  });
});

describe("buildGraph", () => {
  const idx = index([
    { id: "A", hasView: true, children: 2 },
    { id: "a1", parent: "A", links: [{ key: "a1#0", from: "a1", to: "a2", type: "relates", text: "用" }, { key: "a1#1", from: "a1", to: "B", type: "relates", text: "连" }, { key: "a1#2", from: "a1", to: "a1", type: "relates", text: "自" }] },
    { id: "a2", parent: "A", links: [{ key: "a2#0", from: "a2", to: "a1", type: "relates", text: "回", status: "later" }] },
    { id: "B", links: [{ key: "B#0", from: "B", to: "a2", type: "relates", text: "进" }] },
  ] as Partial<IndexPart>[]);

  it("scopes to the subtree, marks outside ends, skips self-links, adds faint tree edges", () => {
    const g = buildGraph(idx, "A");
    expect(g.nodes.map((n) => [n.id, n.outside]).sort()).toEqual([["A", false], ["B", true], ["a1", false], ["a2", false]]);
    const links = g.edges.filter((e) => e.kind === "link").map((e) => `${e.source}->${e.target}:${e.status}`).sort();
    expect(links).toEqual(["B->a2:v1", "a1->B:v1", "a1->a2:v1", "a2->a1:later"]);
    expect(g.edges.filter((e) => e.kind === "tree").map((e) => e.target).sort()).toEqual(["a1", "a2"]);
    expect(g.adjacency.get("a1")?.has("a2")).toBe(true);
  });
  it("whole project at root", () => {
    expect(buildGraph(idx, "root").nodes.filter((n) => !n.outside)).toHaveLength(4);
  });
});

describe("route", () => {
  it("round-trips through the hash and survives junk", () => {
    const r = { mode: "graph" as const, view: "精灵", pops: [{ kind: "part" as const, id: "属性", tab: "links", open: [] }] };
    expect(routeFromHash(routeHash(r))).toEqual(r);
    expect(routeFromHash("#%7Bbroken")).toEqual(EMPTY_ROUTE);
    expect(routeFromHash("")).toEqual(EMPTY_ROUTE);
    expect(routeFromHash(`#${encodeURIComponent('{"mode":"x","view":3}')}`)).toEqual(EMPTY_ROUTE);
  });
  it("navAction: back when the target is the previous entry, so buttons and gestures share one history", () => {
    const a = routeKey({ ...EMPTY_ROUTE });
    const b = routeKey({ ...EMPTY_ROUTE, view: "精灵" });
    const c = routeKey({ ...EMPTY_ROUTE, view: "属性" });
    expect(navAction([a], 0, a, true)).toBe("none");
    expect(navAction([a], 0, b, true)).toBe("push");
    expect(navAction([a, b], 1, a, true)).toBe("back");
    expect(navAction([a, b], 1, c, true)).toBe("push");
    expect(navAction([a, b], 1, c, false)).toBe("replace");
  });
});

describe("layout direction stays put", () => {
  it("only a big size change re-decides the direction", () => {
    const desk = { w: 1440, h: 844 };
    // 拖窗口边这类小变化：不重新决定（打开浮窗现在根本不改变画布尺寸）
    expect(needsRedecide(desk, { w: 1100, h: 844 })).toBe(false);
    expect(needsRedecide(desk, { w: 1300, h: 800 })).toBe(false);
    // 横竖翻转、桌面 → 手机宽度、宽度变化超过 1.5 倍：重新决定
    expect(needsRedecide(desk, { w: 800, h: 900 })).toBe(true);
    expect(needsRedecide({ w: 812, h: 375 }, { w: 375, h: 812 })).toBe(true);
    expect(needsRedecide({ w: 1000, h: 600 }, { w: 700, h: 400 })).toBe(true);
    expect(needsRedecide({ w: 1400, h: 600 }, { w: 900, h: 600 })).toBe(true);
  });

  it("revealViewport only pans, and only when the card is covered", () => {
    const vp = { x: 0, y: 0, zoom: 1 };
    const free = { left: 0, top: 0, right: 700, bottom: 800 };
    expect(revealViewport({ x: 100, y: 100, width: 200, height: 80 }, free, vp)).toBeNull();
    // 卡片在浮窗下面：向左平移到右边留 16px，缩放不变
    expect(revealViewport({ x: 800, y: 100, width: 200, height: 80 }, free, vp)).toEqual({ x: -316, y: 0, zoom: 1 });
    // 手机抽屉：卡片在抽屉下面，向上平移
    expect(revealViewport({ x: 20, y: 600, width: 200, height: 80 }, { left: 0, top: 0, right: 375, bottom: 400 }, { x: 0, y: 0, zoom: 1 })).toEqual({ x: 0, y: -296, zoom: 1 });
    // 缩放后的坐标
    expect(revealViewport({ x: 400, y: 0, width: 100, height: 50 }, free, { x: 100, y: 50, zoom: 1.5 })).toEqual({ x: 100 - (100 + 600 + 150 - 684), y: 50, zoom: 1.5 });
  });
});

describe("peekPlacement: the preview never covers the hovered card", () => {
  const want = { w: 760, h: 550 };
  const covers = (a: { left: number; top: number; right: number; bottom: number }, p: { left: number; top: number; w: number; h: number }) =>
    a.left < p.left + p.w && p.left < a.right && a.top < p.top + p.h && p.top < a.bottom;
  const inside = (p: { left: number; top: number; w: number; h: number }, vw: number, vh: number) => p.left >= 8 && p.top >= 8 && p.left + p.w <= vw - 8 && p.top + p.h <= vh - 8;
  it("uses the full size below the card when it fits, aligned to the card's left edge", () => {
    const a = { left: 100, top: 40, right: 340, bottom: 130 };
    expect(peekPlacement(a, want, 1440, 900)).toEqual({ left: 100, top: 138, w: 760, h: 550, side: "below" });
  });
  it("picks the side with the most room and shrinks to fit it; stays inside the window", () => {
    for (const [a, side] of [
      [{ left: 1100, top: 700, right: 1340, bottom: 790 }, "above"],
      [{ left: 100, top: 300, right: 340, bottom: 460 }, "right"],
      [{ left: 1100, top: 300, right: 1340, bottom: 460 }, "left"],
    ] as const) {
      const p = peekPlacement(a, want, 1440, 900);
      expect(p.side).toBe(side);
      expect(covers(a, p)).toBe(false);
      expect(inside(p, 1440, 900)).toBe(true);
      expect(p.w / p.h).toBeCloseTo(want.w / want.h, 1);
    }
  });
});

describe("viewList / filterViews: the view switcher and the all-views page", () => {
  const part = (id: string, parent: string | undefined, children: number, extra: Record<string, unknown> = {}) =>
    ({ id, name: id, parent, children, hasView: children > 0, summary: `${id} 的摘要`, kind: "area", kindLabel: "分区", internalLinks: 1, ...extra }) as never;
  const parts = [part("A", undefined, 1), part("a1", "A", 2), part("x", "a1", 0), part("y", "a1", 0), part("B", undefined, 0)];
  const index = { name: "项目", top: ["A", "B"], parts, byId: new Map(parts.map((p: { id: string }) => [p.id, p])) } as never;
  it("lists the root and every part that has children, in tree order with depth and path", () => {
    expect(viewList(index).map((v) => [v.id, v.depth, v.path.join("/")])).toEqual([
      ["root", 0, ""],
      ["A", 1, ""],
      ["a1", 2, "A"],
    ]);
  });
  it("filters by name, summary or path; every word must match", () => {
    const all = viewList(index);
    expect(filterViews(all, "").length).toBe(3);
    expect(filterViews(all, "a1").map((v) => v.id)).toEqual(["a1"]);
    expect(filterViews(all, "A 摘要").map((v) => v.id)).toEqual(["A", "a1"]);
    // 名字正好相同的排最前，其次是名字开头相同的，最后是只在摘要或路径里出现的
    expect(filterViews(all, "a").map((v) => v.id)).toEqual(["A", "a1"]);
    expect(filterViews(all, "a1").map((v) => v.id)).toEqual(["a1"]);
    expect(filterViews(all, "项目").map((v) => v.id)).toEqual(["root"]);
    expect(filterViews(all, "不存在")).toEqual([]);
  });
  it("the all-views route id can never be a part id", () => {
    expect(ALL_VIEWS).toMatch(/:/);
    expect(effectiveView(index, ALL_VIEWS)).toBe(ALL_VIEWS);
  });
});
