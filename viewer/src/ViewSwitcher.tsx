// 点 logo 弹出的视图切换面板：搜索框 + "全部视图" + 按层级缩进的所有视图，当前视图高亮。
// ↑↓ 选择，Enter 打开，Esc 关闭；点面板外面关闭
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./context";
import { prefetchView } from "./data";
import { Icon, KindIcon } from "./icons";
import { ALL_VIEWS, filterViews, viewList } from "./logic";
import { navigate } from "./store";

export function ViewSwitcher({ current, onClose }: { current: string; onClose: () => void }) {
  const app = useApp();
  const all = useMemo(() => viewList(app.index), [app.index]);
  const [q, setQ] = useState("");
  const list = filterViews(all, q);
  // 第 0 项是"全部视图"，视图从 1 开始
  const items = [ALL_VIEWS, ...list.map((v) => v.id)];
  const [at, setAt] = useState(() => Math.max(0, items.indexOf(current)));
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    panel.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at]);
  useEffect(() => {
    const down = (ev: PointerEvent) => {
      const t = ev.target as Element;
      if (!panel.current?.contains(t) && !t.closest?.(".brand")) onClose();
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [onClose]);
  const go = (id: string) => {
    onClose();
    navigate({ view: id, pops: [] });
  };
  const onKey = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown") setAt((a) => Math.min(items.length - 1, a + 1));
    else if (ev.key === "ArrowUp") setAt((a) => Math.max(0, a - 1));
    else if (ev.key === "Enter" && items[at]) go(items[at]);
    else if (ev.key === "Escape") onClose();
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  return (
    <div className="switcher" ref={panel} role="dialog" aria-label="切换视图" onKeyDown={onKey}>
      <label className="sw-search">
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          placeholder="搜索视图"
          value={q}
          onChange={(e) => {
            // 输入时同步选中第一个匹配（不放进 effect：紧接着按 Enter 也要打开它）
            const next = e.target.value;
            setQ(next);
            setAt(next.trim() ? (filterViews(all, next).length ? 1 : 0) : Math.max(0, [ALL_VIEWS, ...all.map((v) => v.id)].indexOf(current)));
          }}
          aria-label="搜索视图"
        />
      </label>
      <ul className="sw-list" role="listbox">
        <li
          role="option"
          data-i={0}
          aria-selected={at === 0}
          className={`sw-item all ${at === 0 ? "at" : ""} ${current === ALL_VIEWS ? "current" : ""}`}
          onPointerEnter={() => setAt(0)}
          onClick={() => go(ALL_VIEWS)}
          aria-label="全部视图"
        >
          <Icon name="grid" />
          <span className="sw-name">全部视图</span>
          <span className="sw-note">{all.length} 张图</span>
        </li>
        {list.map((v, k) => {
          const i = k + 1;
          return (
            <li
              key={v.id}
              role="option"
              data-i={i}
              aria-selected={at === i}
              className={`sw-item ${at === i ? "at" : ""} ${current === v.id ? "current" : ""}`}
              style={{ paddingLeft: 10 + (q ? 0 : v.depth * 16) }}
              onPointerEnter={() => {
                setAt(i);
                if (v.id !== "root") prefetchView(v.id);
              }}
              onClick={() => go(v.id)}
              title={v.summary || undefined}
              aria-label={v.id === "root" ? "总览" : v.name}
            >
              {v.id === "root" ? <Icon name="overview" /> : v.kind ? <KindIcon kind={v.kind} label={v.kindLabel ?? v.kind} /> : null}
              <span className="sw-name">{v.id === "root" ? "总览" : v.name}</span>
              {q && v.path.length > 0 && <span className="sw-note">{v.path.join(" › ")}</span>}
            </li>
          );
        })}
        {list.length === 0 && <li className="sw-empty">没有匹配的视图</li>}
      </ul>
    </div>
  );
}
