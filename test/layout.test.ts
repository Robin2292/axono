import { describe, expect, it } from "vitest";
import { type Box, edgeLabel, edgeLabelText, layoutView, routeOrtho } from "../src/layout.js";
import { ROOT } from "../src/model.js";
import { computeView } from "../src/views.js";
import { makeModel, type PartSpec } from "./helpers.js";

const d = (to: string, label?: string) => ({ to, type: "relates", ...(label ? { label } : {}) });
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: Box, outer: Box) =>
  a.x >= outer.x && a.y >= outer.y && a.x + a.width <= outer.x + outer.width && a.y + a.height <= outer.y + outer.height;

const parts: PartSpec[] = [
  { id: "系统" },
  { id: "A", parent: "系统", links: [d("B", "调用"), d("A", "自调用")] },
  { id: "B", parent: "系统", links: [d("C")] },
  { id: "C", parent: "系统" },
  { id: "c1", parent: "C", links: [d("外部服务", "请求")] },
  { id: "D", parent: "系统" },
  { id: "外部服务" },
];
const m = makeModel(parts);

describe("layout (ELK smoke test)", () => {
  it("gives every child and external box a position and size, without overlaps", async () => {
    const v = computeView(m, "系统");
    const lay = await layoutView(v);
    const ids = [...v.children.map((c) => c.id), ...v.externals.map((x) => x.id)];
    expect(Object.keys(lay.nodes).sort()).toEqual(ids.sort());
    const boxes = ids.map((id) => lay.nodes[id]);
    for (const b of boxes) {
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j]), `${ids[i]} / ${ids[j]}`).toBe(false);
    // 子部件在外框里，外部方框在外框外
    expect(lay.frame).toBeDefined();
    for (const c of v.children) expect(inside(lay.nodes[c.id], lay.frame!), c.id).toBe(true);
    for (const x of v.externals) expect(overlap(lay.nodes[x.id], lay.frame!), x.id).toBe(false);
    // 整张图装得下所有方框
    for (const b of [...boxes, lay.frame!]) {
      expect(b.x + b.width).toBeLessThanOrEqual(lay.width);
      expect(b.y + b.height).toBeLessThanOrEqual(lay.height);
    }
  });

  it("routes every edge (internal and external) with labels; self-links are not drawn", async () => {
    const v = computeView(m, "系统");
    const lay = await layoutView(v);
    const all = [...v.edges, ...v.externalEdges];
    expect(all.map((e) => e.id).sort()).toEqual(Object.keys(lay.edges).sort());
    expect(all.some((e) => e.source === e.target)).toBe(false);
    for (const e of all) {
      const el = lay.edges[e.id];
      expect(el.points.length, e.id).toBeGreaterThanOrEqual(2);
      expect(el.label?.text ?? "").toBe(edgeLabelText(e));
    }
  });

  it("lays out the root view without a frame", async () => {
    const lay = await layoutView(computeView(m, ROOT));
    expect(lay.frame).toBeUndefined();
    expect(Object.keys(lay.nodes).sort()).toEqual(["外部服务", "系统"]);
  });

  it("edge label text: verb for direct links, nothing for pure rollups", () => {
    const v = computeView(m, "系统");
    const byId = Object.fromEntries([...v.edges, ...v.externalEdges].map((e) => [e.id, edgeLabelText(e)]));
    expect(byId["e:A->B"]).toBe("调用");
    expect(byId["x:C->外部服务"]).toBe("");
  });

  it("only direct links are written on the line; links from descendants are left to the detail", () => {
    const mm = makeModel([
      { id: "P" },
      { id: "A", parent: "P", links: [d("B", "甲"), d("B", "乙")] },
      { id: "a1", parent: "A", links: [d("B", "丙"), { to: "B", type: "contains" }] },
      { id: "B", parent: "P", links: [d("A", "甲")] },
    ]);
    const e = computeView(mm, "P").edges[0];
    // 文字按方向分开计数：A → B 的"甲"和 B → A 的"甲"是两项
    expect(e.labels).toHaveLength(5);
    expect([e.source, e.target, e.count, e.back, e.direct]).toEqual(["A", "B", 5, 1, 3]);
    expect(edgeLabelText(e)).toBe("甲 · 乙 +1");
    expect(edgeLabel(e).full).toBe("甲\n乙\n← 甲");
  });

  it("is deterministic", async () => {
    const v = computeView(m, "系统");
    expect(await layoutView(v)).toEqual(await layoutView(v));
  });

  describe("ancestors (上级) and links from P itself (§7.3)", () => {
    // 星球 ⊃ 区域 ⊃ {地点甲, 地点乙, 地点丙}；在"区域"的视图里，星球是上级
    const mm = makeModel([
      { id: "星系" },
      { id: "星球", parent: "星系", links: [d("区域", "包含")] },
      { id: "区域", parent: "星球", links: [d("星球", "属于"), d("航线", "连接")] },
      { id: "地点甲", parent: "区域", links: [d("地点乙"), d("星球", "坐标系")] },
      { id: "地点乙", parent: "区域", links: [d("地点丙")] },
      { id: "地点丙", parent: "区域", links: [d("星系", "可见")] },
      { id: "航线" },
    ]);
    const onBorder = (p: { x: number; y: number }, b: Box) =>
      (Math.abs(p.x - b.x) < 1 || Math.abs(p.x - b.x - b.width) < 1) && p.y >= b.y - 1 && p.y <= b.y + b.height + 1
        ? true
        : (Math.abs(p.y - b.y) < 1 || Math.abs(p.y - b.y - b.height) < 1) && p.x >= b.x - 1 && p.x <= b.x + b.width + 1;

    it("marks ancestors as placement top and side externals as side", () => {
      const v = computeView(mm, "区域");
      expect(v.externals.map((x) => [x.id, x.ancestor, x.placement])).toEqual([
        ["星球", true, "top"],
        ["星系", true, "top"],
        ["航线", false, "side"],
      ]);
    });

    it("puts ancestor boxes above the frame, in breadcrumb order, without overlaps", async () => {
      const v = computeView(mm, "区域");
      const lay = await layoutView(v);
      const f = lay.frame!;
      const xs = ["星系", "星球"].map((id) => lay.nodes[id]);
      for (const b of xs) expect(b.y + b.height).toBeLessThan(f.y);
      expect(xs[0].x).toBeLessThan(xs[1].x);
      const all = Object.entries(lay.nodes);
      for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) expect(overlap(all[i][1], all[j][1]), `${all[i][0]} / ${all[j][0]}`).toBe(false);
      expect(overlap(lay.nodes["航线"], f)).toBe(false);
      for (const [, b] of all) {
        expect(b.x + b.width).toBeLessThanOrEqual(lay.width);
        expect(b.y + b.height).toBeLessThanOrEqual(lay.height);
      }
    });

    it("routes every edge to the ancestor from the frame border or the child box to the ancestor's bottom edge", async () => {
      const v = computeView(mm, "区域");
      const lay = await layoutView(v);
      const f = lay.frame!;
      const ancEdges = v.externalEdges.filter((e) => e.source === "星球" || e.target === "星球" || e.source === "星系" || e.target === "星系");
      expect(ancEdges.map((e) => e.id).sort()).toEqual(["x:区域->星球", "x:地点丙->星系", "x:地点甲->星球"].sort());
      for (const e of ancEdges) {
        const pts = lay.edges[e.id].points;
        expect(pts.length, e.id).toBeGreaterThanOrEqual(2);
        const start = pts[0];
        const end = pts[pts.length - 1];
        const box = (id: string) => (id === "区域" ? f : lay.nodes[id]);
        expect(onBorder(start, box(e.source)), `${e.id} start`).toBe(true);
        expect(onBorder(end, box(e.target)), `${e.id} end`).toBe(true);
        // 正交：每一段要么水平要么竖直
        for (let k = 1; k < pts.length; k++) expect(pts[k].x === pts[k - 1].x || pts[k].y === pts[k - 1].y, e.id).toBe(true);
        expect(lay.edges[e.id].label?.text ?? "").toBe(edgeLabelText(e));
      }
      // P 自己连向上级：起点在图框上边
      expect(lay.edges["x:区域->星球"].points[0].y).toBe(f.y);
    });

    it("links from P itself to a side external start on the frame border", async () => {
      const v = computeView(mm, "区域");
      const lay = await layoutView(v);
      const pts = lay.edges["x:区域->航线"].points;
      expect(onBorder(pts[0], lay.frame!)).toBe(true);
      expect(onBorder(pts[pts.length - 1], lay.nodes["航线"])).toBe(true);
    });
  });
});

describe("layout sizes", () => {
  it("uses custom node and label sizes", async () => {
    const v = computeView(m, "系统");
    const lay = await layoutView(v, { sizes: { nodeMinWidth: 300, nodeMaxWidth: 300, nodeHeight: 140, labelHeight: 26 } });
    for (const c of v.children) expect(lay.nodes[c.id]).toMatchObject({ width: 300, height: 140 });
    expect(lay.edges["e:A->B"].label?.height).toBe(26);
  });
});

describe("inline labels", () => {
  it("puts each label box on the midpoint of the edge's longest segment", async () => {
    const v = computeView(m, "系统");
    const lay = await layoutView(v, { inlineLabels: true });
    for (const e of [...v.edges, ...v.externalEdges]) {
      const el = lay.edges[e.id];
      if (!edgeLabelText(e)) {
        expect(el.label, e.id).toBeUndefined();
        continue;
      }
      const cx = el.label!.x + el.label!.width / 2;
      const cy = el.label!.y + el.label!.height / 2;
      const onSegment = el.points.some((p, k) => {
        if (!k) return false;
        const a = el.points[k - 1];
        return Math.min(a.x, p.x) - 1 <= cx && cx <= Math.max(a.x, p.x) + 1 && Math.min(a.y, p.y) - 1 <= cy && cy <= Math.max(a.y, p.y) + 1;
      });
      expect(onSegment, e.id).toBe(true);
    }
  });
});

describe("inline labels spacing", () => {
  it("keeps label boxes clear of every box", async () => {
    const v = computeView(m, "系统");
    for (const direction of ["RIGHT", "DOWN"] as const) {
      const lay = await layoutView(v, { inlineLabels: true, direction, sizes: { layerSpacing: 20 } });
      const boxes = [...Object.values(lay.nodes)];
      for (const [id, el] of Object.entries(lay.edges)) if (el.label) for (const b of boxes) expect(overlap(el.label, b), `${direction} ${id}`).toBe(false);
    }
  });
});

describe("inline labels on ancestor edges", () => {
  it("places labels of edges to ancestors on the path, clear of the ancestor box", async () => {
    const mm = makeModel([
      { id: "汽车" },
      { id: "底盘", parent: "汽车" },
      { id: "车轮", parent: "底盘", links: [d("汽车", "支撑")] },
      { id: "传动轴", parent: "底盘", links: [d("车轮", "驱动")] },
    ]);
    const lay = await layoutView(computeView(mm, "底盘"), { inlineLabels: true });
    const el = lay.edges["x:车轮->汽车"];
    expect(el.label?.text).toBe("支撑");
    expect(overlap(el.label!, lay.nodes["汽车"])).toBe(false);
  });
});

describe("inline labels avoid boxes and each other", () => {
  it("nova-like fan-out: no label covers a box or another label", async () => {
    const mm = makeModel([
      { id: "P" },
      { id: "A", parent: "P", links: [d("B", "生成"), d("C", "决定主属性"), d("D", "额外提供")] },
      { id: "B", parent: "P" },
      { id: "C", parent: "P", links: [d("D", "默认提供")] },
      { id: "D", parent: "P" },
    ]);
    for (const direction of ["RIGHT", "DOWN"] as const) {
      const lay = await layoutView(computeView(mm, "P"), { inlineLabels: true, direction });
      const labels = Object.values(lay.edges).flatMap((e) => (e.label ? [e.label] : []));
      for (const l of labels) for (const b of Object.values(lay.nodes)) expect(overlap(l, b), direction).toBe(false);
      for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) expect(overlap(labels[i], labels[j]), direction).toBe(false);
    }
  });
});

describe("ports", () => {
  it("spreads edges that enter the same box instead of stacking them on one point", async () => {
    const mm = makeModel([
      { id: "P" },
      { id: "A", parent: "P", links: [d("Z", "a")] },
      { id: "B", parent: "P", links: [d("Z", "b")] },
      { id: "C", parent: "P", links: [d("Z", "c")] },
      { id: "D", parent: "P", links: [d("Z", "d")] },
      { id: "Z", parent: "P" },
    ]);
    for (const direction of ["RIGHT", "DOWN"] as const) {
      const lay = await layoutView(computeView(mm, "P"), { inlineLabels: true, direction });
      const ends = Object.values(lay.edges).map((e) => e.points[e.points.length - 1]);
      const key = direction === "RIGHT" ? "y" : "x";
      const vals = ends.map((p) => p[key]).sort((a, b) => a - b);
      for (let i = 1; i < vals.length; i++) expect(vals[i] - vals[i - 1], direction).toBeGreaterThanOrEqual(8);
    }
  });

  it("uses measured sizes when given", async () => {
    const v = computeView(m, "系统");
    const lay = await layoutView(v, { measured: { nodes: { A: { width: 333 } }, labels: { "e:A->B": { width: 99, height: 30 } } } });
    expect(lay.nodes.A.width).toBe(333);
    expect(lay.edges["e:A->B"].label).toMatchObject({ width: 99, height: 30 });
  });
});

describe("collapsed external links (viewer profile)", () => {
  const segHits = (p: { x: number; y: number }, q: { x: number; y: number }, b: Box) =>
    p.y === q.y
      ? p.y > b.y && p.y < b.y + b.height && Math.min(p.x, q.x) < b.x + b.width && Math.max(p.x, q.x) > b.x
      : p.x > b.x && p.x < b.x + b.width && Math.min(p.y, q.y) < b.y + b.height && Math.max(p.y, q.y) > b.y;

  it("routeOrtho goes around obstacles with axis-aligned segments", () => {
    const a = { x: 0, y: 100, width: 60, height: 40 };
    const b = { x: 300, y: 100, width: 60, height: 40 };
    const wall = { x: 140, y: 40, width: 60, height: 160 };
    const pts = routeOrtho(a, b, [wall], { x: -50, y: -50, width: 500, height: 350 });
    expect(pts.length).toBeGreaterThan(2);
    for (let k = 1; k < pts.length; k++) {
      expect(pts[k].x === pts[k - 1].x || pts[k].y === pts[k - 1].y).toBe(true);
      expect(segHits(pts[k - 1], pts[k], wall)).toBe(false);
    }
  });

  it("externals sit beside the frame, are not laid out by ELK, and their routes avoid other cards", async () => {
    const model = makeModel(parts);
    const view = computeView(model, "C");
    const L = await layoutView(view, { inlineLabels: true, collapseExternal: true });
    expect(L.externalCollapsed).toBe(true);
    const ext = L.nodes["外部服务"];
    expect(ext.x).toBeGreaterThan(L.frame!.x + L.frame!.width); // 横排：在图框右边
    const sys = computeView(model, "系统");
    const S = await layoutView(sys, { inlineLabels: true, collapseExternal: true });
    for (const e of sys.externalEdges) {
      const pts = S.edges[e.id].points;
      const others = Object.entries(S.nodes).filter(([id]) => id !== e.source && id !== e.target);
      for (let k = 1; k < pts.length; k++) for (const [, b] of others) expect(segHits(pts[k - 1], pts[k], b)).toBe(false);
    }
  });

  it("each outside card gets an always-visible summary line from the frame border, labelled ×count", async () => {
    const model = makeModel(parts);
    for (const id of ["C", "系统"]) {
      const view = computeView(model, id);
      for (const direction of ["RIGHT", "DOWN"] as const) {
        const L = await layoutView(view, { inlineLabels: true, collapseExternal: true, direction });
        const outsideIds = Object.keys(L.nodes).filter((k) => !view.children.some((c) => c.id === k));
        const expected = new Map<string, number>();
        for (const e of view.externalEdges) for (const k of [e.source, e.target]) if (outsideIds.includes(k)) expected.set(k, (expected.get(k) ?? 0) + e.count);
        expect(Object.keys(L.summaries ?? {}).sort()).toEqual([...expected.keys()].sort());
        const f = L.frame!;
        for (const [k, sm] of Object.entries(L.summaries ?? {})) {
          expect(sm.count).toBe(expected.get(k));
          expect(sm.label?.text).toBe(`×${sm.count}`);
          const p = sm.points[0];
          const onBorder = (p.x === f.x || p.x === f.x + f.width) ? p.y >= f.y && p.y <= f.y + f.height : (p.y === f.y || p.y === f.y + f.height) && p.x >= f.x && p.x <= f.x + f.width;
          expect(onBorder).toBe(true);
          for (let i = 1; i < sm.points.length; i++) {
            expect(sm.points[i].x === sm.points[i - 1].x || sm.points[i].y === sm.points[i - 1].y).toBe(true);
            for (const [other, b] of Object.entries(L.nodes)) if (other !== k && outsideIds.includes(other)) expect(segHits(sm.points[i - 1], sm.points[i], b)).toBe(false);
          }
        }
        if (Object.keys(expected).length || expected.size) expect(L.externalTitle?.text).toBe("相关的其他分区");
      }
    }
  });

  it("long labels keep the top one or two items by count; the rest go into +N with the full list", () => {
    const l = (text: string, k: number) => ({ key: `a#${k}`, from: "a", to: "b", type: "relates", text });
    const base = { id: "x", source: "a", target: "b", back: 0, direct: 0, rollup: false, labels: [] };
    const links = [...Array.from({ length: 30 }, (_, k) => l("偏好", k)), ...Array.from({ length: 5 }, (_, k) => l("可以通过", 30 + k)), l("天气加成", 40), l("时间加成", 41)];
    const e = { ...base, count: links.length, direct: links.length, links };
    const r = edgeLabel(e);
    expect(r.text).toBe("偏好 ×30 · 可以通过 ×5 +2");
    expect(r.full).toBe("偏好 ×30\n可以通过 ×5\n天气加成\n时间加成");
    // 两项连起来太长时只显示一项
    const long = edgeLabel({ ...e, links: [l("头目时附带", 0), l("野外物种至少一个", 1)] });
    expect(long.text).toBe("头目时附带 +1");
  });

});
