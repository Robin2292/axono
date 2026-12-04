// 按需加载：先读 index.json（全部部件的 L0 和连接），进入视图时读 views/<id>.json，打开浮窗时读 parts/<id>.json。
// 同一版本的文件只请求一次（带 ?v= 版本号，可长期缓存）；悬停时预取
import type { IndexJson, IndexPart, PartJson, ViewJson } from "./types";

let version = "";
const cache = new Map<string, Promise<unknown>>();

/** 静态查看器（axono build 写出的 .axono/viewer/）：双击打开时不能 fetch，数据用 <script> 加载 data/*.js */
export const STATIC = (window as unknown as { AXONO_STATIC?: boolean }).AXONO_STATIC === true;
const scriptWaiting = new Map<string, (data: unknown) => void>();
(window as unknown as { __axonoData: (rel: string, data: unknown) => void }).__axonoData = (rel, data) => {
  scriptWaiting.get(rel)?.(data);
  scriptWaiting.delete(rel);
};
function loadScript<T>(url: string): Promise<T> {
  const rel = decodeURIComponent(url.replace(/^data\//, "").replace(/\?.*$/, ""));
  return new Promise<T>((resolve, reject) => {
    scriptWaiting.set(rel, resolve as (d: unknown) => void);
    const s = document.createElement("script");
    s.src = `data/${rel.replace(/\.json$/, ".js").split("/").map(encodeURIComponent).join("/")}`;
    s.onerror = () => {
      scriptWaiting.delete(rel);
      reject(new Error(`404 ${url}`));
    };
    s.onload = () => s.remove();
    document.head.append(s);
  });
}

async function getJson<T>(url: string): Promise<T> {
  if (STATIC) return loadScript<T>(url);
  const res = await fetch(url, { cache: url.includes("?v=") ? "force-cache" : "no-store" });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json() as Promise<T>;
}

function cached<T>(key: string, url: string): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = getJson<T>(url);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export interface ProjectIndex extends IndexJson {
  byId: Map<string, IndexPart>;
  /** 父部件 id（顶层为 root）→ 子部件 id，已按 order 排序 */
  childrenOf: Map<string, string[]>;
}

export async function loadIndex(): Promise<ProjectIndex> {
  const idx = await getJson<IndexJson>("data/index.json");
  if (idx.version !== version) {
    cache.clear();
    version = idx.version;
  }
  const byId = new Map(idx.parts.map((p) => [p.id, p]));
  const childrenOf = new Map<string, string[]>();
  for (const p of idx.parts) {
    const k = p.parent ?? "root";
    if (!childrenOf.has(k)) childrenOf.set(k, []);
    childrenOf.get(k)!.push(p.id);
  }
  return { ...idx, byId, childrenOf };
}

const enc = (id: string) => encodeURIComponent(id);
export const loadView = (id: string) => cached<ViewJson>(`v:${id}`, `data/views/${enc(id)}.json?v=${version}`);
export const loadPart = (id: string) => cached<PartJson>(`p:${id}`, `data/parts/${enc(id)}.json?v=${version}`);
export const prefetchView = (id: string) => void loadView(id).catch(() => {});
export const prefetchPart = (id: string) => void loadPart(id).catch(() => {});

export interface BuildStatus {
  version: string;
  errors: number;
  warnings: number;
  messages: string[];
}

/** 构建状态（axono view 推送）：版本变了就重新加载 */
export function subscribeBuild(cb: (s: BuildStatus) => void): () => void {
  if (STATIC || typeof EventSource === "undefined") return () => {};
  const es = new EventSource("events");
  es.onmessage = (ev) => {
    try {
      cb(JSON.parse(ev.data));
    } catch {
      /* 忽略 */
    }
  };
  return () => es.close();
}
