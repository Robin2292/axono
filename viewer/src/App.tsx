// 查看器外壳：顶栏（面包屑、结构图 / 关系网切换）、画布、浮窗、构建状态
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppContext, makeApp, useApp } from "./context";
import { type BuildStatus, type ProjectIndex, loadIndex, subscribeBuild } from "./data";
import { DiagramView } from "./DiagramView";
import { GraphView } from "./GraphView";
import { Icon, IconSprite } from "./icons";
import { Popovers } from "./Popovers";
import { ALL_VIEWS, effectiveView } from "./logic";
import { Overview } from "./Overview";
import { ViewSwitcher } from "./ViewSwitcher";
import { getRoute, navigate, setHover, useRoute } from "./store";

export function App() {
  const [index, setIndex] = useState<ProjectIndex | null>(null);
  const [error, setError] = useState("");
  const [build, setBuild] = useState<BuildStatus | null>(null);
  const [updated, setUpdated] = useState(false);
  const version = useRef("");

  useEffect(() => {
    const load = (notify: boolean) =>
      loadIndex().then(
        (i) => {
          version.current = i.version;
          setIndex(i);
          setError("");
          if (notify) {
            setUpdated(true);
            setTimeout(() => setUpdated(false), 1800);
          }
        },
        (e) => setError(String(e)),
      );
    void load(false);
    // 文件保存后 axono view 会重建并推送新版本：重新加载，停留在当前画面
    return subscribeBuild((s) => {
      setBuild(s);
      if (s.version && version.current && s.version !== version.current) void load(true);
    });
  }, []);

  const app = useMemo(() => (index ? makeApp(index) : null), [index]);
  if (error && !index)
    return (
      <div className="fatal">
        <Icon name="info" />
        <p>没有找到项目数据。用 <code>npx @robin_z/axono view &lt;项目文件夹&gt;</code> 打开查看器。</p>
        <small>{error}</small>
      </div>
    );
  if (!app) return <div className="booting" aria-busy="true" />;
  return (
    <AppContext.Provider value={app}>
      <IconSprite />
      <Shell build={build} updated={updated} />
    </AppContext.Provider>
  );
}

function Shell({ build, updated }: { build: BuildStatus | null; updated: boolean }) {
  const app = useApp();
  const route = useRoute();
  // 只有一个顶层部件时，根视图直接显示它的子视图
  const view = effectiveView(app.index, route.view);

  const [switcher, setSwitcher] = useState(false);
  useEffect(() => setSwitcher(false), [view]);
  useEffect(() => {
    document.title = view === "root" ? `${app.index.name} · Axono` : view === ALL_VIEWS ? `全部视图 · ${app.index.name}` : `${app.nameOf(view)} · ${app.index.name}`;
  }, [view, app]);
  useEffect(() => setHover(null), [view, route.mode]);

  // 键盘：Esc 关最上层浮窗；Backspace / Alt+← 回上一层视图；G 切换结构图和关系网
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof Element && ev.target.closest("input, select, textarea, [contenteditable]")) return;
      const r = getRoute();
      if (r.view === ALL_VIEWS && ev.key.toLowerCase() === "g") return;
      if (ev.key === "Escape" && r.pops.length) navigate({ pops: r.pops.slice(0, -1) });
      else if ((ev.key === "Backspace" || (ev.altKey && ev.key === "ArrowLeft")) && !r.pops.length && r.view !== "root") {
        ev.preventDefault();
        navigate({ view: r.view === ALL_VIEWS ? "root" : (app.index.byId.get(r.view)?.parent ?? "root"), pops: [] });
      } else if (ev.key.toLowerCase() === "g" && !ev.metaKey && !ev.ctrlKey && !ev.altKey) navigate({ mode: r.mode === "graph" ? "diagram" : "graph" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [app]);

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className={`brand ${switcher ? "open" : ""}`} aria-label="切换视图" aria-expanded={switcher} title="切换视图" onClick={() => setSwitcher((x) => !x)}>
          <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2.5 20.5 7.3v9.4L12 21.5 3.5 16.7V7.3z" />
            <path d="M12 2.5v9.5m0 0 8.5-4.7M12 12l-8.5-4.7M12 12v9.5" className="cut" />
          </svg>
          <span>Axono</span>
          <Icon name="chev" className="brand-chev" />
        </button>
        {switcher && <ViewSwitcher current={view} onClose={() => setSwitcher(false)} />}
        <Crumbs view={view} />
        {view !== ALL_VIEWS && (
        <div className="modes" role="tablist" aria-label="视图">
          <button type="button" role="tab" aria-selected={route.mode === "diagram"} className={route.mode === "diagram" ? "on" : ""} onClick={() => navigate({ mode: "diagram" })} title="结构图（G）">
            <Icon name="diagram" />
            <span>结构</span>
          </button>
          <button type="button" role="tab" aria-selected={route.mode === "graph"} className={route.mode === "graph" ? "on" : ""} onClick={() => navigate({ mode: "graph" })} title="关系网（G）">
            <Icon name="graph" />
            <span>关系</span>
          </button>
        </div>
        )}
      </header>
      <main className="stage">{view === ALL_VIEWS ? <Overview /> : route.mode === "graph" ? <GraphView viewId={view} /> : <DiagramView viewId={view} />}</main>
      <Guard>
        <Popovers />
      </Guard>
      <BuildToast build={build} updated={updated} />
    </div>
  );
}

/** 浮窗出错时只丢掉浮窗，不让整页白屏 */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.error(e);
    navigate({ pops: [] }, { push: false });
    setTimeout(() => this.setState({ failed: false }));
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Crumbs({ view }: { view: string }) {
  const app = useApp();
  const path: string[] = [];
  for (let id: string | undefined = view; id && id !== "root" && id !== ALL_VIEWS; id = app.index.byId.get(id)?.parent) path.unshift(id);
  const all = view === ALL_VIEWS ? [ALL_VIEWS] : ["root", ...path];
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollLeft = ref.current.scrollWidth;
  }, [view]);
  return (
    <nav className="crumbs" aria-label="路径" ref={ref}>
      {all.map((id, k) => {
        const last = k === all.length - 1;
        return (
          <span key={id} className="crumb-wrap">
            {k > 0 && <Icon name="chev" className="sep" />}
            <a
              className={`crumb ${last ? "current" : ""} ${last && k > 0 ? "crumb-in" : ""}`}
              tabIndex={0}
              aria-current={last ? "page" : undefined}
              title={id === "root" ? `总览 · ${app.index.name}` : undefined}
              onClick={() => !last && navigate({ view: id, pops: [] })}
              onKeyDown={(e) => e.key === "Enter" && !last && navigate({ view: id, pops: [] })}
            >
              {id === "root" ? <Icon name="overview" label={`总览 · ${app.index.name}`} className="home" /> : id === ALL_VIEWS ? "全部视图" : app.nameOf(id)}
            </a>
          </span>
        );
      })}
    </nav>
  );
}

function BuildToast({ build, updated }: { build: BuildStatus | null; updated: boolean }) {
  const [open, setOpen] = useState(false);
  if (build && build.errors > 0)
    return (
      <div className="toast error" role="status">
        <button type="button" onClick={() => setOpen(!open)}>
          <Icon name="info" />
          <span>
            <b className="num">{build.errors}</b> 个错误，显示的是上次成功的版本
          </span>
          <Icon name="chev" className={`chev ${open ? "open" : ""}`} />
        </button>
        {open && (
          <ul>
            {build.messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        )}
      </div>
    );
  if (updated)
    return (
      <div className="toast" role="status">
        <Icon name="st-v1" />
        <span>已更新</span>
      </div>
    );
  return null;
}
