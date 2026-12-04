// 全部视图：每个能打开的视图一张卡片（缩略图、名字、所在位置、摘要），可以搜索；点卡片进入那张图。
// 缩略图滚动到可见时才加载视图数据（serve 按需计算布局，大项目不会一次算完）
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./context";
import { loadView } from "./data";
import { Icon, KindIcon } from "./icons";
import { filterViews, viewList, type ViewEntry } from "./logic";
import { navigate } from "./store";
import { Thumb } from "./Thumb";
import type { ViewJson } from "./types";

const TW = 320;
const TH = 168;

export function Overview() {
  const app = useApp();
  const all = useMemo(() => viewList(app.index), [app.index]);
  const [q, setQ] = useState("");
  const list = filterViews(all, q);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // "/" 或 ⌘K 聚焦搜索框
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.key === "/" && !(ev.target instanceof HTMLInputElement)) || (ev.key.toLowerCase() === "k" && (ev.metaKey || ev.ctrlKey))) {
        ev.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="overview">
      <div className="ov-bar">
        <label className="ov-search">
          <Icon name="search" />
          <input
            ref={input}
            type="search"
            placeholder="搜索视图：名字、摘要、所在位置"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && list[0] && navigate({ view: list[0].id, pops: [] })}
            aria-label="搜索视图"
          />
          <kbd>/</kbd>
        </label>
        <span className="ov-count">
          {list.length === all.length ? `${all.length} 张图` : `${list.length} / ${all.length} 张图`}
        </span>
      </div>
      {list.length === 0 ? (
        <p className="ov-empty">没有匹配「{q}」的视图</p>
      ) : (
        <div className="ov-grid">
          {list.map((v) => (
            <ViewCard key={v.id} v={v} />
          ))}
        </div>
      )}
    </div>
  );
}

function ViewCard({ v }: { v: ViewEntry }) {
  const app = useApp();
  const ref = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<ViewJson | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        loadView(v.id).then((x) => alive && setView(x), () => {});
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [v.id, app.index.version]);
  const root = v.id === "root";
  return (
    <button type="button" ref={ref} className={`ov-card ${root ? "root" : ""}`} onClick={() => navigate({ view: v.id, pops: [] })} data-view={v.id} aria-label={root ? `总览 · ${app.index.name}` : [...v.path, v.name].join(" › ")}>
      <div className="ov-thumb">{view ? <Thumb view={view} w={TW} h={TH} /> : <div className="ov-skel" />}</div>
      <div className="ov-meta">
        <div className="ov-title">
          {root ? <Icon name="overview" /> : v.kind ? <KindIcon kind={v.kind} label={v.kindLabel ?? v.kind} /> : null}
          <span className="ov-name">{root ? "总览" : v.name}</span>
        </div>
        <div className="ov-path">{root ? app.index.name : v.path.length ? v.path.join(" › ") : "顶层"}</div>
        {v.summary && !root && <p className="ov-summary">{v.summary}</p>}
        <div className="ov-stats">
          <span>
            <Icon name="children" /> {v.children}
          </span>
          {v.links > 0 && (
            <span>
              <Icon name="links" /> {v.links}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
