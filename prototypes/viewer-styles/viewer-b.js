// Axono 样张 B（选定风格）：浅色圆角卡片。原生 JS + SVG，单文件
// 主次：根视图用大卡片；进入 / 返回时卡片和图框之间做共享元素过渡；历史记录支持浏览器返回手势
(() => {
  "use strict";
  const DATA = JSON.parse(document.getElementById("data").textContent);
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object")
        for (const [sk, sv] of Object.entries(v)) sk.startsWith("--") ? el.style.setProperty(sk, String(sv)) : (el.style[sk] = sv);
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  };
  const put = (el, ...kids) => el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  const SVGNS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs = {}) => {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const params = new URLSearchParams(location.search);
  // 截图用：?still 关掉动效；?play=enter:<id>&freeze=0.45 播放进入过渡并停在 45% 处
  if (params.has("still")) document.documentElement.classList.add("still");
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches || params.has("still");
  const isMobile = () => matchMedia("(max-width: 720px)").matches;
  const EASE = "cubic-bezier(0.22, 0.8, 0.24, 1)";

  // ---------- 图标（自绘，16×16，描边用 currentColor） ----------
  const ICONS = {
    area: '<path d="M8 1.6 14 5v6L8 14.4 2 11V5z"/><path d="M8 5.2 11 7v3.2L8 12l-3-1.8V7z" opacity=".55"/>',
    entity: '<path d="M8 1.8 14 5v6.2L8 14.4 2 11.2V5z"/><path d="M2 5l6 3.2L14 5M8 8.2v6.2"/>',
    enum: '<circle cx="3.4" cy="4" r="1.1" fill="currentColor"/><circle cx="3.4" cy="8" r="1.1" fill="currentColor"/><circle cx="3.4" cy="12" r="1.1" fill="currentColor"/><path d="M6.8 4h7M6.8 8h7M6.8 12h5"/>',
    value: '<path d="M8 2.8 13.2 8 8 13.2 2.8 8z"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/>',
    rule: '<rect x="2" y="2.5" width="12" height="11" rx="1.2"/><path d="M2 6.3h12M6.2 2.5v11M10.1 2.5v11"/>',
    assembly: '<rect x="1.8" y="1.8" width="7.4" height="7.4" rx="1.2"/><rect x="6.8" y="6.8" width="7.4" height="7.4" rx="1.2"/>',
    component: '<path d="M5 2.2h6L14 8l-3 5.8H5L2 8z"/><circle cx="8" cy="8" r="2.1"/>',
    part: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/>',
    "st-v1": '<circle cx="8" cy="8" r="4" fill="currentColor" stroke="none"/>',
    "st-later": '<circle cx="8" cy="8" r="4.4" stroke-dasharray="2.1 1.9"/>',
    "st-never": '<circle cx="8" cy="8" r="4.6"/><path d="M4.8 11.2 11.2 4.8"/>',
    children: '<rect x="2" y="2" width="12" height="12" rx="2.2"/><rect x="5.2" y="5.2" width="5.6" height="5.6" rx="1"/>',
    links: '<circle cx="4" cy="11.5" r="2"/><circle cx="12" cy="4.5" r="2"/><path d="M5.6 10.1 10.4 5.9"/>',
    enter: '<path d="M6 3.5 10.5 8 6 12.5"/>',
    close: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
    back: '<path d="M10 3.5 5.5 8l4.5 4.5"/>',
    out: '<path d="M2.5 8h10M9 4.5 12.5 8 9 11.5"/>',
    in: '<path d="M13.5 8h-10M7 4.5 3.5 8 7 11.5"/>',
    self: '<path d="M4.6 11.2A4.6 4.6 0 1 1 11.6 11"/><path d="M11.8 7.8v3.4H8.4"/>',
    implicit: '<path d="M2 8h12" stroke-dasharray="1.4 2.4"/><circle cx="2.6" cy="8" r="1.3" fill="currentColor"/><circle cx="13.4" cy="8" r="1.3" fill="currentColor"/>',
    up: '<path d="M8 13.5V3M4.2 6.8 8 3l3.8 3.8"/>',
    external: '<path d="M9.5 2.5h4v4M13.5 2.5 7.8 8.2"/><path d="M11.5 9.5v4h-9v-9h4"/>',
    info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4M8 4.6v.4"/>',
    doc: '<path d="M4 1.8h5.5L12.5 5v9.2H4z"/><path d="M6.2 7.5h4M6.2 10h4"/>',
    tag: '<path d="M2.5 2.5h5.6l6 6-5.6 5.6-6-6z"/><circle cx="5.4" cy="5.4" r="1" fill="currentColor"/>',
    chev: '<path d="M6 3.5 10.5 8 6 12.5"/>',
    overview: '<rect x="2" y="2" width="5.2" height="5.2" rx="1.2"/><rect x="8.8" y="2" width="5.2" height="5.2" rx="1.2"/><rect x="2" y="8.8" width="5.2" height="5.2" rx="1.2"/><rect x="8.8" y="8.8" width="5.2" height="5.2" rx="1.2"/>',
  };
  (() => {
    const sprite = s("svg", { width: "0", height: "0", style: "position:absolute", "aria-hidden": "true" });
    sprite.innerHTML = Object.entries(ICONS)
      .map(([id, d]) => `<symbol id="i-${id}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</symbol>`)
      .join("");
    document.body.prepend(sprite);
  })();
  const ico = (name, label, cls = "") =>
    h("span", {
      class: `ico ico-${name} ${cls}`,
      role: label ? "img" : undefined,
      "aria-label": label || undefined,
      "aria-hidden": label ? undefined : "true",
      title: label || undefined,
      html: `<svg viewBox="0 0 16 16"><use href="#i-${ICONS[name] ? name : "part"}"/></svg>`,
    });
  const kindIcon = (kind, label) => ico(ICONS[kind] ? kind : "part", label, `kind kind-${kind}`);
  const statusIcon = (status) => (status ? ico(`st-${status}`, statusLabel(status), `status st-${status}`) : null);

  // ---------- 状态和历史 ----------
  // state = { proj, view, pops: [{ kind: "part", id, tab, open } | { kind: "edge", view, edge }], hover? }
  const defaultProj = document.documentElement.dataset.project;
  let state = { proj: DATA.projects.some((p) => p.id === defaultProj) ? defaultProj : DATA.projects[0].id, view: "root", pops: [] };
  const P = () => DATA.projects.find((p) => p.id === state.proj) || DATA.projects[0];
  const part = (id) => P().parts[id];
  const nameOf = (id) => (id === "root" ? P().name : (part(id)?.l1.name ?? id));
  const statusLabel = (id) => P().statuses.find((x) => x.id === id)?.label ?? id;
  /** 能进入：有视图并且有子部件（只有矩阵的规则部件在浮窗里看矩阵就够了） */
  const canEnter = (id) => !!P().views[id] && (part(id)?.l1.childList.length ?? 0) > 0;
  const typeLabel = (id) => P().linkTypes.find((x) => x.id === id)?.label ?? id;

  function parseHash() {
    try {
      const raw = decodeURIComponent(location.hash.slice(1));
      if (!raw) return null;
      const st = JSON.parse(raw);
      if (!st || !DATA.projects.some((p) => p.id === st.proj)) return null;
      const next = { proj: st.proj, view: st.view || "root", pops: st.pops || [] };
      if (st.hover) next.hover = st.hover;
      return next;
    } catch {
      return null;
    }
  }
  function sanitize() {
    if (!P().views[state.view]) state.view = "root";
    state.pops = state.pops.filter((p) => (p.kind === "edge" ? P().views[p.view] : part(p.id)));
  }
  /** 本页推进历史的状态记录：返回类操作如果正好退到上一条，就走浏览器返回，和手势保持同一条路径 */
  const trail = [];
  let trailAt = -1;
  const keyOf = (st) => JSON.stringify({ proj: st.proj, view: st.view, pops: st.pops });
  /** 换视图、开关浮窗进历史（浏览器返回 / 触控板手势可以退回）；换标签页只替换当前记录 */
  function setState(patch, { push = true } = {}) {
    const { hover: _drop, ...rest } = state;
    const next = { ...rest, ...patch };
    if (push && trailAt > 0 && trail[trailAt - 1] === keyOf(next)) {
      history.back();
      return;
    }
    state = next;
    const url = `#${encodeURIComponent(JSON.stringify(state))}`;
    try {
      if (push) {
        history.pushState({ at: trailAt + 1 }, "", url);
        trail.length = trailAt + 1;
        trail.push(keyOf(state));
        trailAt++;
      } else {
        history.replaceState({ at: trailAt }, "", url);
        trail[trailAt] = keyOf(state);
      }
    } catch {
      /* 某些预览环境不允许改地址 */
    }
    render();
  }

  // ---------- 极简 markdown（正文 L2） ----------
  function inline(t) {
    return esc(t)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, id, alias) =>
        part(id) ? `<a class="mention" data-id="${esc(id)}" tabindex="0">${esc(alias || id)}</a>` : `<span class="mention missing">${esc(alias || id)}</span>`,
      )
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<span class="ext-link" title="$2">$1</span>');
  }
  function markdown(src) {
    const lines = src.split("\n");
    const out = [];
    let i = 0;
    const isTable = (k) => /^\s*\|/.test(lines[k] || "") && /^\s*\|?\s*:?-{2,}/.test(lines[k + 1] || "");
    const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    while (i < lines.length) {
      const l = lines[i];
      if (/^\s*$/.test(l)) {
        i++;
        continue;
      }
      if (/^```/.test(l)) {
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
      } else if (isTable(i)) {
        const head = cells(l);
        i += 2;
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        out.push(
          `<div class="md-table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
            .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
            .join("")}</tbody></table></div>`,
        );
      } else if (/^#{1,6}\s/.test(l)) {
        const n = Math.min(6, l.match(/^#+/)[0].length + 2);
        out.push(`<h${n}>${inline(l.replace(/^#+\s*/, ""))}</h${n}>`);
        i++;
      } else if (/^\s*([-*]|\d+\.)\s/.test(l)) {
        const ordered = /^\s*\d+\./.test(l);
        const items = [];
        while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/, ""));
        const tag = ordered ? "ol" : "ul";
        out.push(`<${tag}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${tag}>`);
      } else if (/^>\s?/.test(l)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
        out.push(`<blockquote>${inline(buf.join(" "))}</blockquote>`);
      } else {
        const buf = [];
        while (i < lines.length && !/^\s*$/.test(lines[i]) && !isTable(i) && !/^(#{1,6}\s|```|>|\s*([-*]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]);
        out.push(`<p>${inline(buf.join("\n")).replace(/\n/g, "<br>")}</p>`);
      }
    }
    return out.join("");
  }

  // ---------- 画布 ----------
  const stage = $(".stage");
  const wrap = $(".canvas-wrap");
  const canvas = $(".canvas");
  const svg = $(".edges");
  const nodes = $(".nodes");
  let current = null;
  let scale = 1;
  /** 用户缩放（双指 / 触控板捏合 / Ctrl+滚轮），换视图时归 1 */
  let userZoom = 1;
  let lastViewKey = "";
  let clickTimer = 0;
  let adjacency = new Map();

  function edgeStatus(links) {
    const st = links.map((l) => l.status || "v1");
    if (st.every((x) => x === "never")) return "never";
    if (st.every((x) => x === "later" || x === "never")) return "later";
    return "v1";
  }

  /** 根视图的大卡片额外显示两行摘要和子部件预览 */
  function card(x, role, box, index, tier, focusMarks) {
    const hasView = canEnter(x.id);
    const kids = tier === "lg" && role === "child" ? (part(x.id)?.l1.childList ?? []) : [];
    const el = h(
      "div",
      {
        class: `card tier-${tier} role-${role} st-${x.status || "none"} ${hasView ? "has-view" : ""}`,
        style: { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`, "--i": index },
        "data-id": x.id,
        tabindex: "0",
        role: "button",
        "aria-label": `${x.name}，${x.kindLabel}${x.status ? `，${statusLabel(x.status)}` : ""}`,
        onclick: (ev) => {
          ev.stopPropagation();
          clearTimeout(clickTimer);
          // 单击延迟一点：单击会重绘画布，立即执行的话双击的第二下落在新元素上
          clickTimer = setTimeout(() => openPart(x.id), hasView && !isMobile() ? 220 : 0);
        },
        ondblclick: (ev) => {
          ev.stopPropagation();
          clearTimeout(clickTimer);
          if (hasView) enterView(x.id);
        },
        onkeydown: (ev) => {
          if (ev.key === "Enter") (ev.shiftKey && hasView ? enterView : openPart)(x.id);
        },
        onmouseenter: () => highlight(x.id),
        onmouseleave: () => highlight(null),
        onfocus: () => highlight(x.id),
        onblur: () => highlight(null),
      },
      h(
        "div",
        { class: "card-head" },
        kindIcon(x.kind, x.kindLabel),
        h("span", { class: "card-name" }, x.name),
        statusIcon(x.status),
        role === "ancestor" ? ico("up", "上级", "role-ico") : role === "external" ? ico("external", "外部部件", "role-ico") : null,
      ),
      h("div", { class: "card-summary" }, x.summary),
      role === "child"
        ? h(
            "div",
            { class: "card-foot" },
            kids.length
              ? h(
                  "span",
                  { class: "kids", title: kids.map((k) => k.name).join("、") },
                  ico("children"),
                  h("span", { class: "kids-names" }, kids.map((k) => k.name).join(" · ")),
                  h("b", { class: "num" }, kids.length),
                )
              : x.children
                ? h("span", { class: "stat", title: `子部件 ${x.children}` }, ico("children"), h("b", { class: "num" }, x.children))
                : null,
            h("span", { class: "stat", title: `连接：子树内 ${x.internalLinks}，对外 ${x.externalLinks}` }, ico("links"), h("b", { class: "num" }, x.internalLinks + x.externalLinks)),
            hasView ? ico("enter", "可以进入", "enter") : null,
          )
        : null,
    );
    if (focusMarks?.length) {
      const to = focusMarks.filter((f) => f.direction === "to-focus").length;
      el.append(
        h(
          "div",
          { class: "focus-mark", title: focusMarks.map((f) => `${nameOf(f.link.from)} ${f.link.text} ${nameOf(f.link.to)}`).join("\n") },
          ico(to ? "up" : "in"),
          h("b", { class: "num" }, focusMarks.length),
        ),
      );
    }
    return el;
  }

  function avail() {
    const cs = getComputedStyle(stage);
    return {
      w: stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      h: stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
    };
  }
  /** fit-to-view：整张图放进可视区并居中；放大最多 1.6 倍；放不下时保证可读（桌面 0.8、手机 0.6），宁可滚动 */
  function scaleFor(L) {
    const a = avail();
    const floor = isMobile() ? 0.6 : 0.8;
    const fit = Math.min(1.6, a.w / L.width, a.h / L.height);
    return Math.max(fit, Math.min(floor, a.w / L.width));
  }
  function pickLayout(v) {
    const all = Object.values(v.layouts || { RIGHT: v.layout });
    return all.reduce((best, L) => (scaleFor(L) > scaleFor(best) + 0.02 ? L : best));
  }

  /** 记下当前画面里方框的屏幕位置，供共享元素过渡用 */
  function snapshotRects() {
    const rects = new Map();
    for (const el of $$(".card, .frame", nodes)) rects.set(`${el.classList.contains("frame") ? "frame" : "card"}:${el.dataset.id}`, el.getBoundingClientRect());
    return rects;
  }

  function renderCanvas(prevRects) {
    const v = P().views[state.view];
    const L = (current = pickLayout(v));
    const viewKey = `${state.proj}/${state.view}`;
    const entering = viewKey !== lastViewKey;
    if (entering) userZoom = 1;
    lastViewKey = viewKey;
    const tier = state.view === "root" ? "lg" : "md";
    nodes.replaceChildren();
    svg.replaceChildren();
    canvas.classList.remove("focusing", "entering", "morphing");
    canvas.style.width = `${L.width}px`;
    canvas.style.height = `${L.height}px`;
    svg.setAttribute("width", L.width);
    svg.setAttribute("height", L.height);
    svg.setAttribute("viewBox", `0 0 ${L.width} ${L.height}`);
    const defs = s("defs");
    for (const st of ["v1", "later", "never", "hl"]) {
      const m = s("marker", { id: `arrow-${st}`, viewBox: "0 0 10 10", refX: "8.5", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" });
      m.append(s("path", { d: "M1,1.2 L8.6,5 L1,8.8", class: `arrow st-${st}` }));
      defs.append(m);
    }
    svg.append(defs);

    adjacency = new Map();
    const adj = (id) => adjacency.get(id) || (adjacency.set(id, { edges: new Set(), peers: new Set() }), adjacency.get(id));

    if (L.frame) {
      const f = L.frame;
      const fx = v.focus;
      nodes.append(
        h(
          "div",
          { class: `frame st-${fx.status || "none"}`, style: { left: `${f.x}px`, top: `${f.y}px`, width: `${f.width}px`, height: `${f.height}px` }, "data-id": v.id },
          h(
            "button",
            { class: "frame-title", onclick: (ev) => (ev.stopPropagation(), openPart(v.id)), onmouseenter: () => highlight(v.id), onmouseleave: () => highlight(null) },
            kindIcon(fx.kind, fx.kindLabel),
            h("span", { class: "frame-name" }, v.name),
            statusIcon(fx.status),
          ),
        ),
      );
    }
    const marks = new Map();
    for (const f of v.focusLinks) {
      if (!marks.has(f.child)) marks.set(f.child, []);
      marks.get(f.child).push(f);
    }
    let i = 0;
    for (const x of v.externals.filter((e) => e.placement === "top")) nodes.append(card(x, "ancestor", L.nodes[x.id], i++, tier));
    for (const c of v.children) nodes.append(card(c, "child", L.nodes[c.id], i++, tier, marks.get(c.id)));
    for (const x of v.externals.filter((e) => e.placement !== "top")) nodes.append(card(x, "external", L.nodes[x.id], i++, tier));

    for (const e of [...v.edges, ...v.externalEdges]) {
      const el = L.edges[e.id];
      if (!el || el.points.length < 2) continue;
      adj(e.source).edges.add(e.id);
      adj(e.target).edges.add(e.id);
      adj(e.source).peers.add(e.target);
      adj(e.target).peers.add(e.source);
      const st = edgeStatus(e.links);
      const d = roundedPath(el.points, 10);
      const g = s("g", { class: `edge st-${st} ${e.rollup ? "rollup" : "direct"}`, "data-edge": e.id });
      g.append(s("path", { d, class: "edge-hit" }), s("path", { d, class: "edge-line", "marker-end": `url(#arrow-${st})` }), s("path", { d, class: "edge-flow" }));
      g.addEventListener("click", (ev) => (ev.stopPropagation(), openEdge(e.id)));
      g.addEventListener("mouseenter", () => highlightEdge(e));
      g.addEventListener("mouseleave", () => highlight(null));
      svg.append(g);
      // 标签用引擎预留的框：宽高和文字都来自布局，不会超出预留位置去压线
      if (el.label)
        nodes.append(
          h(
            "button",
            {
              class: `edge-label st-${st} ${e.rollup ? "rollup" : "direct"}`,
              style: { left: `${el.label.x}px`, top: `${el.label.y}px`, width: `${el.label.width}px`, height: `${el.label.height}px` },
              "data-edge": e.id,
              title: e.rollup ? `共 ${e.count} 条，其中直接 ${e.direct} 条` : undefined,
              "aria-label": `${el.label.text}${e.rollup ? `（共 ${e.count} 条，其中直接 ${e.direct} 条）` : ""}`,
              onclick: (ev) => (ev.stopPropagation(), openEdge(e.id)),
              onmouseenter: () => highlightEdge(e),
              onmouseleave: () => highlight(null),
            },
            el.label.text,
          ),
        );
    }
    fit();
    if (state.hover) highlight(state.hover);
    const top = state.pops[state.pops.length - 1];
    for (const c of $$(".card", nodes)) c.classList.toggle("selected", top?.kind === "part" && c.dataset.id === top.id);
    if (entering && !reduceMotion()) animateEntry(prevRects);
  }

  /** 折线拐角做成小圆角，线条更柔和 */
  function roundedPath(pts, r) {
    if (pts.length < 3) return pts.map((p, k) => `${k ? "L" : "M"}${p.x},${p.y}`).join(" ");
    let d = `M${pts[0].x},${pts[0].y}`;
    for (let k = 1; k < pts.length - 1; k++) {
      const a = pts[k - 1];
      const b = pts[k];
      const c = pts[k + 1];
      const r1 = Math.min(r, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
      const p1 = { x: b.x - Math.sign(b.x - a.x) * r1, y: b.y - Math.sign(b.y - a.y) * r1 };
      const p2 = { x: b.x + Math.sign(c.x - b.x) * r1, y: b.y + Math.sign(c.y - b.y) * r1 };
      d += ` L${p1.x},${p1.y} Q${b.x},${b.y} ${p2.x},${p2.y}`;
    }
    const z = pts[pts.length - 1];
    return `${d} L${z.x},${z.y}`;
  }

  /**
   * 进场：
   * - 进入子视图：上一屏被点的卡片平滑展开成这一屏的图框（共享元素），子部件随后浮现
   * - 返回上层：上一屏的图框收回成这一屏里对应的卡片
   * - 其它：方框依次浮起
   */
  function animateEntry(prevRects) {
    const v = P().views[state.view];
    const cRect = canvas.getBoundingClientRect();
    const toCanvas = (r) => ({ x: (r.left - cRect.left) / scale, y: (r.top - cRect.top) / scale, w: r.width / scale, h: r.height / scale });
    const frameEl = $(".frame", nodes);
    const fromCard = prevRects?.get(`card:${v.id}`);
    const fromFrame = prevRects && [...prevRects.keys()].find((k) => k.startsWith("frame:"));
    const backTo = fromFrame && $(`.card[data-id="${CSS.escape(fromFrame.slice(6))}"]`, nodes);
    const anims = [];
    const morph = (el, from, dur) => {
      const to = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      return el.animate(
        [
          { left: `${from.x}px`, top: `${from.y}px`, width: `${from.w}px`, height: `${from.h}px` },
          { left: `${to.x}px`, top: `${to.y}px`, width: `${to.w}px`, height: `${to.h}px` },
        ],
        { duration: dur, easing: EASE },
      );
    };
    if (frameEl && fromCard) {
      canvas.classList.add("morphing");
      anims.push(morph(frameEl, toCanvas(fromCard), 520));
      const root = getComputedStyle(document.documentElement);
      frameEl.animate([{ backgroundColor: root.getPropertyValue("--surface").trim(), borderRadius: root.getPropertyValue("--card-radius").trim() }, {}], { duration: 520, easing: EASE });
    } else if (backTo && prevRects) {
      canvas.classList.add("morphing", "collapsing");
      backTo.classList.add("morph-target");
      anims.push(morph(backTo, toCanvas(prevRects.get(fromFrame)), 460));
    } else canvas.classList.add("entering");
    // 其余方框和连线：依次浮现
    const rest = $$(".card, .edge-label", nodes).filter((el) => el !== backTo);
    rest.forEach((el, k) =>
      anims.push(
        el.animate([{ opacity: 0, transform: "translateY(10px) scale(0.98)" }, { opacity: 1, transform: "none" }], {
          duration: 420,
          delay: (frameEl && fromCard ? 260 : backTo ? 160 : 40) + Math.min(k, 12) * 32,
          easing: EASE,
          fill: "backwards",
        }),
      ),
    );
    anims.push(svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: frameEl && fromCard ? 420 : 240, easing: EASE, fill: "backwards" }));
    Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => canvas.classList.remove("morphing", "collapsing", "entering"));
    return anims;
  }

  /** 悬停联动：相关的线和对端方框高亮，其余柔和淡出 */
  function highlight(id) {
    canvas.classList.toggle("focusing", !!id);
    const a = id ? adjacency.get(id) : null;
    for (const el of $$("[data-edge]", canvas)) el.classList.toggle("hl", !!a && a.edges.has(el.dataset.edge));
    for (const el of $$(".card, .frame", canvas)) el.classList.toggle("hl", !!id && (el.dataset.id === id || (!!a && a.peers.has(el.dataset.id))));
    for (const el of $$(".edge.hl .edge-line", svg)) el.setAttribute("marker-end", "url(#arrow-hl)");
    for (const g of $$(".edge:not(.hl)", svg)) {
      const st = [...g.classList].find((c) => c.startsWith("st-"));
      g.querySelector(".edge-line").setAttribute("marker-end", `url(#arrow-${st?.slice(3) || "v1"})`);
    }
  }
  function highlightEdge(e) {
    canvas.classList.add("focusing");
    for (const el of $$("[data-edge]", canvas)) el.classList.toggle("hl", el.dataset.edge === e.id);
    for (const el of $$(".card, .frame", canvas)) el.classList.toggle("hl", el.dataset.id === e.source || el.dataset.id === e.target);
  }

  function fit() {
    const L = current;
    scale = scaleFor(L) * userZoom;
    canvas.style.transform = `scale(${scale})`;
    wrap.style.width = `${L.width * scale}px`;
    wrap.style.height = `${L.height * scale}px`;
  }

  // ---------- 面包屑 ----------
  function renderCrumbs() {
    const v = P().views[state.view];
    const path = ["root", ...v.breadcrumb.map((b) => b.id), ...(state.view === "root" ? [] : [state.view])];
    const crumbs = $(".crumbs");
    crumbs.replaceChildren();
    path.forEach((id, k) => {
      if (k) crumbs.append(h("span", { class: "sep", "aria-hidden": "true" }, ico("chev")));
      const last = k === path.length - 1;
      crumbs.append(
        h(
          "a",
          {
            class: `crumb ${last ? "current" : ""} ${k === path.length - 1 && k > 0 ? "crumb-in" : ""}`,
            tabindex: "0",
            title: id === "root" ? `总览 · ${P().name}` : undefined,
            "aria-current": last ? "page" : undefined,
            onclick: () => !last && setState({ view: id, pops: [] }),
          },
          id === "root" ? ico("overview", `总览 · ${P().name}`, "home") : nameOf(id),
        ),
      );
    });
    crumbs.scrollLeft = crumbs.scrollWidth;
  }

  // ---------- 浮窗 ----------
  const popKey = (p) => (p.kind === "part" ? `p:${p.id}` : `e:${p.view}:${p.edge}`);
  const findEdge = (view, id) => {
    const v = P().views[view];
    return v && [...v.edges, ...v.externalEdges].find((e) => e.id === id);
  };
  const popTitle = (p) => {
    if (p.kind === "part") return nameOf(p.id);
    const e = findEdge(p.view, p.edge);
    return e ? `${nameOf(e.source)} → ${nameOf(e.target)}` : "连线";
  };
  function openPart(id) {
    const top = state.pops[state.pops.length - 1];
    if (top && top.kind === "part" && top.id === id) return;
    const d = part(id);
    if (!d) return;
    setState({ pops: [...state.pops, { kind: "part", id, tab: d.matrix ? "matrix" : "summary", open: [] }] });
  }
  const openEdge = (edgeId) => setState({ pops: [...state.pops, { kind: "edge", view: state.view, edge: edgeId }] });
  const enterView = (id) => setState({ view: id, pops: [] });
  function updateTop(patch) {
    const pops = state.pops.slice();
    pops[pops.length - 1] = { ...pops[pops.length - 1], ...patch };
    setState({ pops }, { push: false });
  }
  const closeTo = (k) => setState({ pops: state.pops.slice(0, k) });

  const other = (id, name) => h("a", { class: "link-other", tabindex: "0", onclick: () => openPart(id), onkeydown: (ev) => ev.key === "Enter" && openPart(id) }, name);
  const linkItem = (l, dir) =>
    h(
      "li",
      { class: `link st-${l.status || "v1"}${l.implicit ? " implicit" : ""}` },
      ico(dir === "out" ? "out" : dir === "in" ? "in" : "self", dir === "out" ? "出去" : dir === "in" ? "进来" : "自身关系", "dir"),
      h("span", { class: "link-main" }, h("span", { class: "link-text" }, l.display), dir === "self" ? null : other(l.other, l.otherName)),
      h(
        "span",
        { class: "link-meta" },
        l.value ? h("span", { class: `value v-${l.value}` }, l.value) : null,
        l.card ? h("span", { class: "card-num num", title: `基数（源:目标）${l.card}` }, l.card) : null,
        l.implicit ? ico("implicit", "由矩阵推出") : null,
        l.status && l.status !== "v1" ? statusIcon(l.status) : null,
      ),
      l.note ? h("div", { class: "link-note" }, l.note) : null,
    );
  function group(icon, label, items) {
    if (!items.length) return null;
    return h("section", { class: "group" }, h("h4", {}, ico(icon), h("span", {}, label), h("b", { class: "num" }, items.length)), h("ul", { class: "links" }, items));
  }

  function partPop(p, isTop) {
    const d = part(p.id);
    const x = d.l1;
    const hasView = canEnter(p.id) && p.id !== state.view;
    const tabs = [
      ["summary", "info", "概要", null],
      ["links", "links", "连接", x.outgoing.length + x.incoming.length + x.selfLinks.length],
      ["body", "doc", "正文", d.sections.length],
    ];
    if (d.matrix) tabs.push(["matrix", "rule", "矩阵", null]);
    const body = h("div", { class: "pop-body", "data-tab": p.tab });
    if (p.tab === "summary") {
      put(
        body,
        h(
          "div",
          { class: "stats" },
          h("div", { class: "stat-big", title: "子部件" }, h("b", { class: "num" }, x.childList.length), h("small", {}, ico("children"), "子部件")),
          h("div", { class: "stat-big", title: "子树内的连接" }, h("b", { class: "num" }, x.internalLinks), h("small", {}, ico("links"), "内部连接")),
          h("div", { class: "stat-big", title: "对外的连接" }, h("b", { class: "num" }, x.externalLinks), h("small", {}, ico("external"), "对外连接")),
        ),
        x.childList.length
          ? h("div", { class: "chips" }, x.childList.map((c) => h("button", { class: `chip st-${c.status || "none"}`, onclick: () => openPart(c.id) }, kindIcon(c.kind, c.kindLabel), c.name, statusIcon(c.status))))
          : null,
        (x.tags || []).length ? h("div", { class: "chips tags" }, x.tags.map((t) => h("span", { class: "chip tag" }, ico("tag"), t))) : null,
        group("self", "自身关系", x.selfLinks.map((l) => linkItem(l, "self"))),
      );
    } else if (p.tab === "links") {
      put(
        body,
        group("out", "出去", x.outgoing.map((l) => linkItem(l, "out"))),
        group("in", "进来", x.incoming.map((l) => linkItem(l, "in"))),
        group("self", "自身关系", x.selfLinks.map((l) => linkItem(l, "self"))),
      );
      if (!body.childElementCount) body.append(h("p", { class: "empty" }, "—"));
    } else if (p.tab === "body") {
      if (!d.sections.length) body.append(h("p", { class: "empty" }, "—"));
      for (const sec of d.sections) {
        const key = sec.heading || "（开头）";
        const open = (p.open || []).includes(key);
        const chars = x.sections.find((z) => z.heading === sec.heading)?.chars ?? 0;
        body.append(
          h(
            "section",
            { class: `sec ${open ? "open" : ""}` },
            h(
              "button",
              { class: "sec-head", "aria-expanded": String(open), onclick: () => updateTop({ open: open ? p.open.filter((k) => k !== key) : [...(p.open || []), key] }), disabled: !isTop },
              h("span", { class: "sec-title" }, key),
              h("span", { class: "num sec-len" }, `${chars} 字`),
              ico("chev", null, "chev"),
            ),
            open ? h("div", { class: "md", html: markdown(sec.text) }) : null,
          ),
        );
      }
    } else if (p.tab === "matrix" && d.matrix) {
      const m = d.matrix;
      const cell = (r, c) => m.cells.find((z) => z.row === r && z.col === c);
      put(
        body,
        h(
          "div",
          { class: "matrix-wrap" },
          h(
            "table",
            { class: "matrix" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                h("th", { class: "corner", title: `行：${nameOf(m.rowsEnum)}；列：${nameOf(m.colsEnum)}` }, h("span", { class: "corner-r" }, nameOf(m.rowsEnum)), h("span", { class: "corner-c" }, nameOf(m.colsEnum))),
                m.cols.map((c) => h("th", { class: "col" }, other(c.id, c.name))),
              ),
            ),
            h(
              "tbody",
              {},
              m.rows.map((r, ri) =>
                h(
                  "tr",
                  { style: { "--r": ri } },
                  h("th", { class: "row" }, other(r.id, r.name)),
                  m.cols.map((c) => {
                    const z = cell(r.id, c.id);
                    return z?.value
                      ? h("td", { class: `v v-${z.value}`, title: `${r.name} × ${c.name}：${z.value}` }, z.value)
                      : h("td", { class: "v blank", title: `${r.name} × ${c.name}：${m.blank || "空白"}` }, m.blank || "");
                  }),
                ),
              ),
            ),
          ),
        ),
        m.values ? h("div", { class: "matrix-legend" }, m.values.map((v) => h("span", { class: `v v-${v}` }, v)), m.blank ? h("span", { class: "v blank" }, m.blank) : null) : null,
      );
    }
    return [
      h(
        "header",
        { class: "pop-head" },
        h("div", { class: "pop-title" }, kindIcon(x.kind, x.kindLabel), h("h2", {}, x.name), statusIcon(x.status)),
        h("p", { class: "pop-summary" }, x.summary),
        hasView ? h("button", { class: "btn primary enter-btn", onclick: () => enterView(p.id), disabled: !isTop }, "进入", ico("enter")) : null,
        h(
          "div",
          { class: "tabs", role: "tablist" },
          tabs.map(([id, icon, label, n]) =>
            h(
              "button",
              { class: `tab ${p.tab === id ? "on" : ""}`, role: "tab", "aria-selected": String(p.tab === id), onclick: () => updateTop({ tab: id }), disabled: !isTop },
              ico(icon),
              h("span", {}, label),
              n ? h("b", { class: "num" }, n) : null,
            ),
          ),
        ),
      ),
      body,
    ];
  }

  function edgePop(p) {
    const e = findEdge(p.view, p.edge);
    if (!e) return [h("div", { class: "pop-body" }, "—")];
    return [
      h(
        "header",
        { class: "pop-head" },
        h("div", { class: "pop-title edge-title" }, other(e.source, nameOf(e.source)), ico("out"), other(e.target, nameOf(e.target))),
        h(
          "div",
          { class: "stats" },
          h("div", { class: "stat-big" }, h("b", { class: "num" }, e.count), h("small", {}, ico("links"), "连接")),
          h("div", { class: "stat-big" }, h("b", { class: "num" }, e.direct), h("small", {}, ico("out"), "直接")),
        ),
      ),
      h(
        "div",
        { class: "pop-body" },
        h(
          "ul",
          { class: "links" },
          e.links.map((l) =>
            h(
              "li",
              { class: `link st-${l.status || "v1"}${l.implicit ? " implicit" : ""}` },
              h("span", { class: "link-main" }, other(l.from, nameOf(l.from)), h("span", { class: "link-text" }, l.text), other(l.to, nameOf(l.to))),
              h(
                "span",
                { class: "link-meta" },
                l.value ? h("span", { class: `value v-${l.value}` }, l.value) : null,
                l.implicit ? ico("implicit", "由矩阵推出") : null,
                l.status && l.status !== "v1" ? statusIcon(l.status) : null,
              ),
            ),
          ),
        ),
      ),
    ];
  }

  let prevPops = [];
  function renderPops() {
    const layer = $(".pops");
    // 被关掉的浮窗：留一份副本做退场动画（桌面向右淡出，手机向下滑出）
    const old = [...layer.children];
    const keep = state.pops.map(popKey);
    old.forEach((el, k) => {
      if (reduceMotion() || keep[k] === prevPops[k]?.key || el.classList.contains("leaving")) return;
      const r = el.getBoundingClientRect();
      const clone = el.cloneNode(true);
      clone.classList.add("leaving");
      clone.classList.remove("pop-in", "tab-in");
      Object.assign(clone.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, right: "auto", bottom: "auto", transform: "none", pointerEvents: "none", margin: "0" });
      $(".pops-exit").append(clone);
      clone
        .animate(isMobile() ? [{ transform: "none" }, { transform: "translateY(100%)" }] : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(16px) scale(0.98)" }], { duration: 240, easing: EASE, fill: "forwards" })
        .finished.then(() => clone.remove(), () => clone.remove());
    });
    layer.replaceChildren();
    const n = state.pops.length;
    state.pops.forEach((p, k) => {
      const isTop = k === n - 1;
      const key = popKey(p);
      const prev = prevPops[k];
      const isNew = !prev || prev.key !== key;
      const tabChanged = !isNew && prev.tab !== p.tab;
      const el = h(
        "section",
        {
          class: `pop ${isTop ? "top" : "under"} ${p.kind === "part" && p.tab === "matrix" ? "wide" : ""} pop-${p.kind} ${isNew && !reduceMotion() ? "pop-in" : ""} ${tabChanged ? "tab-in" : ""}`,
          style: { "--k": k, "--depth": n - 1 - k, zIndex: 10 + k },
          role: "dialog",
          "aria-label": popTitle(p),
          onclick: (ev) => {
            const a = ev.target.closest(".mention");
            if (a) openPart(a.dataset.id);
            else if (!isTop) closeTo(k + 1);
          },
        },
        h("div", { class: "grabber", "aria-hidden": "true" }),
        h(
          "div",
          { class: "pop-bar" },
          k > 0
            ? h(
                "button",
                { class: "back-btn", onclick: (ev) => (ev.stopPropagation(), closeTo(k)), title: "返回（Esc）" },
                ico("back"),
                h("span", {}, popTitle(state.pops[k - 1])),
              )
            : h("span", { class: "spacer" }),
          h("button", { class: "icon-btn close", onclick: (ev) => (ev.stopPropagation(), closeTo(0)), title: "全部关闭", "aria-label": "全部关闭" }, ico("close")),
        ),
        ...(p.kind === "part" ? partPop(p, isTop) : edgePop(p)),
      );
      if (isTop) enableSheetDrag(el, k);
      layer.append(el);
    });
    prevPops = state.pops.map((p) => ({ key: popKey(p), tab: p.tab }));
    $(".scrim").classList.toggle("on", n > 0);
    document.body.classList.toggle("has-pops", n > 0);
  }

  /** 手机：抽屉可以往下拖，超过三分之一高度或者甩得够快就关闭这一层 */
  function enableSheetDrag(el, k) {
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let v = 0;
    let dragging = false;
    const handle = (ev) => ev.target.closest(".grabber, .pop-bar, .pop-head") && !ev.target.closest("button, a, [role=tab]");
    el.addEventListener("pointerdown", (ev) => {
      if (!isMobile() || !handle(ev)) return;
      dragging = true;
      startY = lastY = ev.clientY;
      lastT = performance.now();
      try {
        el.setPointerCapture(ev.pointerId);
      } catch {
        /* 合成事件没有真实指针 */
      }
      el.classList.add("dragging");
    });
    el.addEventListener("pointermove", (ev) => {
      if (!dragging) return;
      const dy = Math.max(0, ev.clientY - startY);
      const now = performance.now();
      v = (ev.clientY - lastY) / Math.max(1, now - lastT);
      lastY = ev.clientY;
      lastT = now;
      el.style.transform = `translateY(${dy}px)`;
      $(".scrim").style.opacity = String(Math.max(0, 1 - dy / el.offsetHeight));
    });
    const end = (ev) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove("dragging");
      const dy = Math.max(0, ev.clientY - startY);
      $(".scrim").style.opacity = "";
      if (dy > el.offsetHeight / 3 || (v > 0.6 && dy > 48)) {
        el.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(100%)" }], { duration: 220, easing: EASE }).finished.then(() => closeTo(k));
        el.style.transform = "translateY(100%)";
      } else {
        el.animate([{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], { duration: 260, easing: EASE });
        el.style.transform = "";
      }
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  function renderProjectPick() {
    const sel = $("#project");
    if (!sel.options.length) for (const p of DATA.projects) sel.append(h("option", { value: p.id }, p.name));
    sel.value = state.proj;
  }

  /** 换视图时，旧画面复制一份留在原处淡出，和新画面的进场叠在一起，不会"啪"地消失 */
  function ghostOut() {
    const r = wrap.getBoundingClientRect();
    const ghost = wrap.cloneNode(true);
    ghost.classList.add("ghost");
    ghost.removeAttribute("style");
    Object.assign(ghost.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0", pointerEvents: "none", zIndex: "0" });
    document.body.append(ghost);
    ghost.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.985)" }], { duration: 260, easing: EASE, fill: "forwards" }).finished.then(() => ghost.remove(), () => ghost.remove());
  }

  function render() {
    sanitize();
    const viewChanged = `${state.proj}/${state.view}` !== lastViewKey;
    const prevRects = viewChanged && lastViewKey ? snapshotRects() : null;
    if (viewChanged && lastViewKey && !reduceMotion()) ghostOut();
    renderProjectPick();
    const top = state.pops[state.pops.length - 1];
    document.body.classList.toggle("has-wide-pop", top?.kind === "part" && top.tab === "matrix");
    renderPops();
    renderCanvas(prevRects);
    renderCrumbs();
  }

  /** 往上一层视图（Backspace / Alt+← / 手势都会走浏览器历史，这里给键盘一个直达） */
  function upOneLevel() {
    if (state.view === "root") return;
    const v = P().views[state.view];
    setState({ view: v.breadcrumb.length ? v.breadcrumb[v.breadcrumb.length - 1].id : "root", pops: [] });
  }

  // 缩放：触控板捏合（浏览器发 ctrl+wheel）或 Ctrl+滚轮；手机双指
  const setZoom = (z) => {
    userZoom = Math.min(3, Math.max(0.5, z));
    fit();
  };
  stage.addEventListener(
    "wheel",
    (ev) => {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      setZoom(userZoom * Math.exp(-ev.deltaY * 0.01));
    },
    { passive: false },
  );
  const touches = new Map();
  let pinch = null;
  stage.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "touch") return;
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: userZoom };
    }
  });
  stage.addEventListener("pointermove", (ev) => {
    if (!touches.has(ev.pointerId)) return;
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch && touches.size === 2) {
      const [a, b] = [...touches.values()];
      setZoom(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
    }
  });
  const lift = (ev) => {
    touches.delete(ev.pointerId);
    if (touches.size < 2) pinch = null;
  };
  stage.addEventListener("pointerup", lift);
  stage.addEventListener("pointercancel", lift);

  $("#project").addEventListener("change", (ev) => setState({ proj: ev.target.value, view: "root", pops: [] }));
  stage.addEventListener("click", () => state.pops.length && closeTo(0));
  $(".scrim").addEventListener("click", () => closeTo(0));
  document.addEventListener("keydown", (ev) => {
    if (ev.target instanceof Element && ev.target.closest("input, select, textarea")) return;
    if (ev.key === "Escape" && state.pops.length) closeTo(state.pops.length - 1);
    else if ((ev.key === "Backspace" || (ev.altKey && ev.key === "ArrowLeft")) && !state.pops.length) {
      ev.preventDefault();
      upOneLevel();
    }
  });
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      lastViewKey = `${state.proj}/${state.view}`;
      renderCanvas(null);
    }, 80);
  });
  window.addEventListener("popstate", (ev) => {
    if (ev.state && typeof ev.state.at === "number") trailAt = ev.state.at;
    const st = parseHash();
    state = st || { proj: state.proj, view: "root", pops: [] };
    render();
  });
  const initial = parseHash();
  if (initial) state = initial;
  try {
    history.replaceState({ at: 0 }, "", `#${encodeURIComponent(JSON.stringify(state))}`);
    trail.push(keyOf(state));
    trailAt = 0;
  } catch {
    /* 忽略 */
  }
  render();

  // 截图：?play=enter:<id>&freeze=0.45 → 从当前视图进入 <id>，停在过渡的 45% 处
  const play = params.get("play");
  if (play && play.startsWith("enter:")) {
    const target = play.slice(6);
    document.documentElement.classList.remove("still");
    setTimeout(() => {
      enterView(target);
      const f = parseFloat(params.get("freeze") || "");
      if (f >= 0 && f <= 1)
        for (const a of document.getAnimations()) {
          const t = a.effect?.getComputedTiming?.();
          if (!t) continue;
          a.pause();
          a.currentTime = f * 900;
        }
    }, 50);
  }
})();
