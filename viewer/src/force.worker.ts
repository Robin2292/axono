// 关系网的力导向布局在 Worker 里算，不卡界面。算完一次性返回坐标
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";

export interface ForceIn {
  key: string;
  nodes: { id: string; r: number; depth: number }[];
  links: { source: string; target: string; kind: "link" | "tree" }[];
}
export interface ForceOut {
  key: string;
  positions: Record<string, { x: number; y: number }>;
  ms: number;
}

type N = SimulationNodeDatum & { id: string; r: number; depth: number };
type L = SimulationLinkDatum<N> & { kind: "link" | "tree" };

self.onmessage = (ev: MessageEvent<ForceIn>) => {
  const t0 = performance.now();
  const { key } = ev.data;
  const nodes: N[] = ev.data.nodes.map((n, i) => {
    // 初始位置按层级排成同心圆，收敛更快、结果更稳定（同样的输入得到同样的图）
    const a = (i / Math.max(1, ev.data.nodes.length)) * Math.PI * 2;
    const rad = 60 + n.depth * 120;
    return { ...n, x: Math.cos(a) * rad, y: Math.sin(a) * rad };
  });
  const links: L[] = ev.data.links.map((l) => ({ ...l }));
  const n = nodes.length;
  const sim = forceSimulation<N>(nodes)
    .force(
      "link",
      forceLink<N, L>(links)
        .id((d) => d.id)
        .distance((l) => (l.kind === "tree" ? 46 : 110))
        .strength((l) => (l.kind === "tree" ? 0.9 : 0.25)),
    )
    .force("charge", forceManyBody<N>().strength(-260).distanceMax(600).theta(n > 800 ? 1.2 : 0.9))
    .force("collide", forceCollide<N>((d) => d.r + 34).iterations(2))
    .force("x", forceX<N>(0).strength(0.04))
    .force("y", forceY<N>(0).strength(0.06))
    .stop();
  const ticks = Math.min(600, Math.ceil(Math.log(sim.alphaMin()) / Math.log(1 - sim.alphaDecay())));
  for (let i = 0; i < ticks; i++) sim.tick();
  const positions: ForceOut["positions"] = {};
  for (const d of nodes) positions[d.id] = { x: Math.round(d.x ?? 0), y: Math.round(d.y ?? 0) };
  (self as unknown as Worker).postMessage({ key, positions, ms: Math.round(performance.now() - t0) } satisfies ForceOut);
};
