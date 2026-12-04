// 浮窗：部件（L1 + 正文 L2 + 矩阵）和连线（背后的具体连接）。按需加载；叠层时下层缩小变暗；手机上是可以下拉关闭的抽屉
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useApp } from "./context";
import { STATIC, loadPart, loadView } from "./data";
import { Icon, KindIcon, StatusIcon } from "./icons";
import { renderMarkdown } from "./markdown";
import { navigate, useRoute, type Pop } from "./store";
import type { L1Link, PartJson, ViewEdge } from "./types";

const popKey = (p: Pop) => (p.kind === "part" ? `p:${p.id}` : `e:${p.view}:${p.edge}`);
const isMobile = () => matchMedia("(max-width: 720px)").matches;

function useLoaded<T>(load: () => Promise<T>, deps: unknown[]): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    setV(null);
    load().then(
      (x) => alive && setV(x),
      () => {},
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

export function Popovers() {
  const route = useRoute();
  const n = route.pops.length;
  // 被关掉的浮窗留一会儿做退场动画
  const prev = useRef<Pop[]>([]);
  const [leaving, setLeaving] = useState<{ p: Pop; k: number }[]>([]);
  useLayoutEffect(() => {
    const keep = route.pops.map(popKey);
    const gone = prev.current.map((p, k) => ({ p, k })).filter(({ p, k }) => keep[k] !== popKey(p));
    prev.current = route.pops;
    if (gone.length === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setLeaving(gone);
    const t = setTimeout(() => setLeaving([]), 260);
    return () => clearTimeout(t);
  }, [route.pops]);
  useEffect(() => {
    document.body.classList.toggle("has-pops", n > 0);
    const top = route.pops[n - 1];
    document.body.classList.toggle("has-wide-pop", top?.kind === "part" && top.tab === "matrix");
  }, [route.pops, n]);
  return (
    <>
      <div className={`scrim ${n ? "on" : ""}`} onClick={() => navigate({ pops: [] })} />
      <div className="pops">
        {route.pops.map((p, k) => (
          <PopShell key={`${popKey(p)}@${k}`} p={p} k={k} n={n} />
        ))}
      </div>
      <div className="pops pops-exit" aria-hidden="true">
        {leaving.map(({ p, k }) => (
          <PopShell key={`leave:${popKey(p)}@${k}`} p={p} k={k} n={k + 1} leaving />
        ))}
      </div>
    </>
  );
}

function PopShell({ p, k, n, leaving = false }: { p: Pop; k: number; n: number; leaving?: boolean }) {
  const app = useApp();
  const route = useRoute();
  const ref = useRef<HTMLElement>(null);
  const isTop = k === n - 1 && !leaving;
  const closeTo = (to: number) => navigate({ pops: route.pops.slice(0, to) });
  useSheetDrag(ref, isTop, () => closeTo(k));
  const prevPop = k > 0 ? route.pops[k - 1] : undefined;
  const prevTitle = prevPop ? title(app, prevPop) : "";
  return (
    <section
      ref={ref}
      className={`pop ${isTop ? "top" : "under"} ${p.kind === "part" && p.tab === "matrix" ? "wide" : ""} pop-${p.kind} ${leaving ? "leaving" : "pop-in"}`}
      style={{ ["--k" as string]: k, ["--depth" as string]: n - 1 - k, zIndex: 10 + k }}
      role="dialog"
      aria-label={title(app, p)}
      onClick={(ev) => {
        const a = (ev.target as Element).closest(".mention") as HTMLElement | null;
        if (a?.dataset.id) openPart(route.pops, a.dataset.id);
        else if (!isTop && !leaving) closeTo(k + 1);
      }}
    >
      <div className="grabber" aria-hidden="true" />
      <div className="pop-bar">
        {k > 0 && prevPop ? (
          <button type="button" className="back-btn" onClick={(ev) => (ev.stopPropagation(), closeTo(k))} title="返回（Esc）">
            <Icon name="back" />
            <span>{prevTitle}</span>
          </button>
        ) : (
          <span className="spacer" />
        )}
        <button type="button" className="icon-btn close" onClick={(ev) => (ev.stopPropagation(), closeTo(0))} title="全部关闭" aria-label="全部关闭">
          <Icon name="close" />
        </button>
      </div>
      {p.kind === "part" ? <PartPop p={p} isTop={isTop} /> : <EdgePop p={p} />}
    </section>
  );
}

function title(app: ReturnType<typeof useApp>, p: Pop): string {
  return p.kind === "part" ? app.nameOf(p.id) : p.edge.replace(/^[ex]:/, "").split("->").map((id) => app.nameOf(id)).join(" — ");
}

function openPart(pops: Pop[], id: string) {
  const t = pops[pops.length - 1];
  if (t?.kind === "part" && t.id === id) return;
  navigate({ pops: [...pops, { kind: "part", id, tab: "summary", open: [] }] });
}

const Other = ({ id, name }: { id: string; name: string }) => {
  const route = useRoute();
  return (
    <a className="link-other" tabIndex={0} onClick={() => openPart(route.pops, id)} onKeyDown={(e) => e.key === "Enter" && openPart(route.pops, id)}>
      {name}
    </a>
  );
};

function LinkItem({ l, dir }: { l: L1Link; dir: "out" | "in" | "self" }) {
  const app = useApp();
  return (
    <li className={`link st-${l.status || "v1"}${l.implicit ? " implicit" : ""}`}>
      <Icon name={dir === "self" ? "self" : dir} label={dir === "out" ? "出去" : dir === "in" ? "进来" : "自身关系"} className="dir" />
      <span className="link-main">
        <span className="link-text">{l.display}</span>
        {dir !== "self" && <Other id={l.other} name={l.otherName} />}
      </span>
      <span className="link-meta">
        {l.value && <span className={`value v-${l.value}`}>{l.value}</span>}
        {l.card && (
          <span className="card-num num" title={`基数（源:目标）${l.card}`}>
            {l.card}
          </span>
        )}
        {l.implicit && <Icon name="implicit" label="由矩阵推出" />}
        {l.status && l.status !== "v1" && <StatusIcon status={l.status} label={app.statusLabel(l.status)} />}
      </span>
      {l.note && <div className="link-note">{l.note}</div>}
    </li>
  );
}

function Group({ icon, label, items }: { icon: string; label: string; items: ReactNode[] }) {
  if (!items.length) return null;
  return (
    <section className="group">
      <h4>
        <Icon name={icon} />
        <span>{label}</span>
        <b className="num">{items.length}</b>
      </h4>
      <ul className="links">{items}</ul>
    </section>
  );
}

const PartPop = memo(function PartPop({ p, isTop }: { p: Extract<Pop, { kind: "part" }>; isTop: boolean }) {
  const app = useApp();
  const route = useRoute();
  const d = useLoaded<PartJson>(() => loadPart(p.id), [p.id, app.index.version]);
  const idx = app.index.byId.get(p.id);
  const update = (patch: Partial<typeof p>) => {
    const pops = route.pops.slice();
    pops[pops.length - 1] = { ...p, ...patch };
    navigate({ pops }, { push: false });
  };
  if (!idx) return null;
  const x = d?.l1;
  const enter = app.canEnter(p.id) && p.id !== route.view;
  const tabs: [string, string, string, number | null][] = [
    ["summary", "info", "概要", null],
    ["links", "links", "连接", x ? x.outgoing.length + x.incoming.length + x.selfLinks.length : null],
    ["body", "doc", "正文", d ? d.sections.length : null],
  ];
  if (d?.matrix) tabs.push(["matrix", "rule", "矩阵", null]);
  const tab = p.tab === "matrix" && d && !d.matrix ? "summary" : p.tab;
  return (
    <>
      <header className="pop-head">
        <div className="pop-title">
          <KindIcon kind={idx.kind} label={idx.kindLabel} />
          <h2>{idx.name}</h2>
          <StatusIcon status={idx.status} label={app.statusLabel(idx.status)} />
        </div>
        <p className="pop-summary">{idx.summary}</p>
        <PartActions id={p.id} file={idx.file} />
        {enter && (
          <button type="button" className="btn primary enter-btn" onClick={() => navigate({ view: p.id, pops: [] })} disabled={!isTop}>
            进入
            <Icon name="enter" />
          </button>
        )}
        <div className="tabs" role="tablist">
          {tabs.map(([id, icon, label, n]) => (
            <button key={id} type="button" className={`tab ${tab === id ? "on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => update({ tab: id })} disabled={!isTop}>
              <Icon name={icon} />
              <span>{label}</span>
              {n ? <b className="num">{n}</b> : null}
            </button>
          ))}
        </div>
      </header>
      <div className="pop-body" key={tab}>
        {!d ? (
          <div className="skeleton" aria-busy="true">
            <i />
            <i />
            <i />
          </div>
        ) : tab === "summary" ? (
          <>
            <div className="stats">
              <Stat n={x!.childList.length} icon="children" label="子部件" />
              <Stat n={x!.internalLinks} icon="links" label="内部连接" />
              <Stat n={x!.externalLinks} icon="external" label="对外连接" />
            </div>
            {x!.childList.length > 0 && (
              <div className="chips">
                {x!.childList.map((c) => (
                  <button key={c.id} type="button" className={`chip st-${c.status || "none"}`} onClick={() => openPart(route.pops, c.id)}>
                    <KindIcon kind={c.kind} label={c.kindLabel} />
                    {c.name}
                    <StatusIcon status={c.status} label={app.statusLabel(c.status)} />
                  </button>
                ))}
              </div>
            )}
            {x!.tags.length > 0 && (
              <div className="chips tags">
                {x!.tags.map((t) => (
                  <span key={t} className="chip tag">
                    <Icon name="tag" />
                    {t}
                  </span>
                ))}
              </div>
            )}
            <Group icon="self" label="自身关系" items={x!.selfLinks.map((l) => <LinkItem key={l.key} l={l} dir="self" />)} />
          </>
        ) : tab === "links" ? (
          <>
            <Group icon="out" label="出去" items={x!.outgoing.map((l) => <LinkItem key={l.key} l={l} dir="out" />)} />
            <Group icon="in" label="进来" items={x!.incoming.map((l) => <LinkItem key={l.key} l={l} dir="in" />)} />
            <Group icon="self" label="自身关系" items={x!.selfLinks.map((l) => <LinkItem key={l.key} l={l} dir="self" />)} />
            {x!.outgoing.length + x!.incoming.length + x!.selfLinks.length === 0 && <p className="empty">—</p>}
          </>
        ) : tab === "body" ? (
          d.sections.length === 0 ? (
            <p className="empty">—</p>
          ) : (
            d.sections.map((sec) => {
              const key = sec.heading || "（开头）";
              const open = p.open.includes(key);
              const chars = x!.sections.find((z) => z.heading === sec.heading)?.chars ?? 0;
              return (
                <section key={key} className={`sec ${open ? "open" : ""}`}>
                  <button type="button" className="sec-head" aria-expanded={open} disabled={!isTop} onClick={() => update({ open: open ? p.open.filter((z) => z !== key) : [...p.open, key] })}>
                    <span className="sec-title">{key}</span>
                    <span className="num sec-len">{chars} 字</span>
                    <Icon name="chev" className="chev" />
                  </button>
                  {open && <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(sec.text, (id) => app.index.byId.has(id)) }} />}
                </section>
              );
            })
          )
        ) : d.matrix ? (
          <Matrix m={d.matrix} />
        ) : null}
      </div>
    </>
  );
});

const Stat = ({ n, icon, label }: { n: number; icon: string; label: string }) => (
  <div className="stat-big">
    <b className="num">{n}</b>
    <small>
      <Icon name={icon} />
      {label}
    </small>
  </div>
);

function Matrix({ m }: { m: NonNullable<PartJson["matrix"]> }) {
  const app = useApp();
  const cell = new Map(m.cells.map((c) => [`${c.row}\u0000${c.col}`, c]));
  return (
    <>
      <div className="matrix-wrap">
        <table className="matrix">
          <thead>
            <tr>
              <th className="corner" title={`行：${app.nameOf(m.rowsEnum)}；列：${app.nameOf(m.colsEnum)}`}>
                <span className="corner-r">{app.nameOf(m.rowsEnum)}</span>
                <span className="corner-c">{app.nameOf(m.colsEnum)}</span>
              </th>
              {m.cols.map((c) => (
                <th key={c.id} className="col">
                  <Other id={c.id} name={c.name} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r, ri) => (
              <tr key={r.id} style={{ ["--r" as string]: ri }}>
                <th className="row">
                  <Other id={r.id} name={r.name} />
                </th>
                {m.cols.map((c) => {
                  const z = cell.get(`${r.id}\u0000${c.id}`);
                  return z?.value ? (
                    <td key={c.id} className={`v v-${z.value}`} title={`${r.name} × ${c.name}：${z.value}`}>
                      {z.value}
                    </td>
                  ) : (
                    <td key={c.id} className="v blank" title={`${r.name} × ${c.name}：${m.blank || "空白"}`}>
                      {m.blank || ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {m.values && (
        <div className="matrix-legend">
          {m.values.map((v) => (
            <span key={v} className={`v v-${v}`}>
              {v}
            </span>
          ))}
          {m.blank && <span className="v blank">{m.blank}</span>}
        </div>
      )}
    </>
  );
}

function EdgePop({ p }: { p: Extract<Pop, { kind: "edge" }> }) {
  const app = useApp();
  const v = useLoaded(() => loadView(p.view), [p.view, app.index.version]);
  const e: ViewEdge | undefined = v ? [...v.edges, ...v.externalEdges].find((x) => x.id === p.edge) : undefined;
  if (!v) return <div className="pop-body"><div className="skeleton"><i /><i /></div></div>;
  if (!e) return <div className="pop-body"><p className="empty">—</p></div>;
  // 按方向分组：source → target 一组，反方向（back）一组；组内按文字归在一起
  const inSub = (id: string, root: string) => {
    for (let x: string | undefined = id; x; x = app.index.byId.get(x)?.parent) if (x === root) return true;
    return false;
  };
  // 一端可能是另一端的祖先（上级）：从更具体的那端判断
  const fwd = e.links.filter((l) => inSub(l.from, e.source) && !inSub(l.from, e.target));
  const rev = e.links.filter((l) => !fwd.includes(l));
  const group = (title: string, ls: typeof e.links) => {
    if (ls.length === 0) return null;
    // 组内按连接文字归类，条数多的在前："偏好 44"下面列"地面 → 高温"
    const byText = new Map<string, typeof e.links>();
    for (const l of ls) (byText.get(l.text) ?? byText.set(l.text, []).get(l.text)!).push(l);
    const kinds = [...byText].sort((a, b) => b[1].length - a[1].length);
    return (
      <section className="link-group" key={title}>
        <h4>
          {title} <span className="num">{ls.length}</span>
        </h4>
        {kinds.map(([text, xs]) => (
          <LinkKind key={text} text={text} links={xs} />
        ))}
      </section>
    );
  };
  return (
    <>
      <header className="pop-head">
        <div className="pop-title edge-title">
          <Other id={e.source} name={app.nameOf(e.source)} />
          <Icon name={e.back ? "both" : "out"} />
          <Other id={e.target} name={app.nameOf(e.target)} />
        </div>
        <div className="stats two">
          <Stat n={e.count} icon="links" label="连接" />
          <Stat n={e.direct} icon="out" label="直接" />
        </div>
      </header>
      <div className="pop-body">
        {group(`${app.nameOf(e.source)} → ${app.nameOf(e.target)}`, fwd)}
        {group(`${app.nameOf(e.target)} → ${app.nameOf(e.source)}`, rev)}
      </div>
    </>
  );
}

/** 复制文字：优先用剪贴板 API，不可用时（例如双击打开的静态查看器）退回到选中文字复制 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/**
 * 浮窗里的两个小按钮：在编辑器中打开这个部件的 .md（由本机的 axono view 打开，静态查看器里没有），
 * 复制引用 [[id]]（粘贴给 AI，或写进别的部件正文）
 */
function PartActions({ id, file }: { id: string; file: string }) {
  const [note, setNote] = useState("");
  const flash = (t: string) => {
    setNote(t);
    setTimeout(() => setNote(""), 1600);
  };
  const open = async () => {
    try {
      const r = await fetch(`open?id=${encodeURIComponent(id)}`, { method: "POST", headers: { "x-axono": "1" } });
      flash(r.ok ? "已在编辑器中打开" : "打开失败");
    } catch {
      flash("打开失败");
    }
  };
  const ref = `[[${id}]]`;
  return (
    <div className="pop-actions">
      {!STATIC && (
        <button type="button" className="btn ghost small" onClick={open} title={`用编辑器打开 ${file}（可以用环境变量 AXONO_EDITOR 指定编辑器）`}>
          <Icon name="doc" />
          在编辑器中打开
        </button>
      )}
      <button type="button" className="btn ghost small" onClick={async () => flash((await copyText(ref)) ? `已复制 ${ref}` : "复制失败")} title={`复制 ${ref}，粘贴给 AI 或写进别的部件`}>
        <Icon name="copy" />
        复制引用
      </button>
      <span className="pop-actions-note" role="status">
        {note}
      </span>
    </div>
  );
}

const FOLD_AT = 8;

/** 连线明细里的一类连接：标题是连接文字和条数，下面列两端；超过 FOLD_AT 条时先收起 */
function LinkKind({ text, links }: { text: string; links: ViewEdge["links"] }) {
  const app = useApp();
  const [all, setAll] = useState(links.length <= FOLD_AT + 2);
  const shown = all ? links : links.slice(0, FOLD_AT);
  return (
    <div className="link-kind">
      <div className="link-kind-head">
        <span className="link-text">{text}</span>
        <span className="num">{links.length}</span>
      </div>
      <ul className="links">
        {shown.map((l) => (
          <li key={l.key} className={`link st-${l.status || "v1"}${l.implicit ? " implicit" : ""}`}>
            <span className="link-main">
              <Other id={l.from} name={app.nameOf(l.from)} />
              <Icon name="out" className="link-arrow" />
              <Other id={l.to} name={app.nameOf(l.to)} />
            </span>
            <span className="link-meta">
              {l.value && <span className={`value v-${l.value}`}>{l.value}</span>}
              {l.implicit && <Icon name="implicit" label="由矩阵推出" />}
              {l.status && l.status !== "v1" && <StatusIcon status={l.status} label={app.statusLabel(l.status)} />}
            </span>
          </li>
        ))}
      </ul>
      {!all && (
        <button type="button" className="link-more" onClick={() => setAll(true)}>
          展开其余 {links.length - FOLD_AT} 条
        </button>
      )}
    </div>
  );
}

/** 手机：抽屉往下拖，超过三分之一高度或甩得够快就关闭这一层，否则回弹 */
function useSheetDrag(ref: React.RefObject<HTMLElement | null>, active: boolean, close: () => void) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let v = 0;
    let dragging = false;
    const handle = (t: EventTarget | null) => t instanceof Element && !!t.closest(".grabber, .pop-bar, .pop-head") && !t.closest("button, a, [role=tab]");
    const down = (ev: PointerEvent) => {
      if (!isMobile() || !handle(ev.target)) return;
      dragging = true;
      startY = lastY = ev.clientY;
      lastT = performance.now();
      try {
        el.setPointerCapture(ev.pointerId);
      } catch {
        /* 合成事件没有真实指针 */
      }
      el.classList.add("dragging");
    };
    const move = (ev: PointerEvent) => {
      if (!dragging) return;
      const dy = Math.max(0, ev.clientY - startY);
      const now = performance.now();
      v = (ev.clientY - lastY) / Math.max(1, now - lastT);
      lastY = ev.clientY;
      lastT = now;
      el.style.transform = `translateY(${dy}px)`;
    };
    const up = (ev: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove("dragging");
      const dy = Math.max(0, ev.clientY - startY);
      if (dy > el.offsetHeight / 3 || (v > 0.6 && dy > 48)) {
        el.style.transform = "translateY(100%)";
        setTimeout(close, 200);
      } else {
        el.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], { duration: 260, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" });
        el.style.transform = "";
      }
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [ref, active, close]);
}
