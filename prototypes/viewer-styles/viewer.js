// Axono 风格样张：共用的查看器逻辑（原生 JS + SVG）。三种风格只换 CSS
// 类型、状态、方向用自绘图标表达；名称就是标题；动效尊重 prefers-reduced-motion（见 base.css）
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
      // CSS 变量（--x）只能用 setProperty 设置
      else if (k === "style" && typeof v === "object") for (const [sk, sv] of Object.entries(v)) sk.startsWith("--") ? el.style.setProperty(sk, String(sv)) : (el.style[sk] = sv);
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(3)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  };
  /** append 会把 null 当成文字 "null" 插入，这里先过滤掉 */
  const put = (el, ...kids) => el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
  const SVGNS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs = {}) => {
    const el = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // 截图时地址带 ?still：关掉动效，直接画最终状态
  if (/[?&]still\b/.test(location.search)) document.documentElement.classList.add("still");
  const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isMobile = () => matchMedia("(max-width: 720px)").matches;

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
    "st-v1": '<circle cx="8" cy="8" r="4.2" fill="currentColor" stroke="none"/>',
    "st-later": '<circle cx="8" cy="8" r="4.6" stroke-dasharray="2.1 1.9"/>',
    "st-never": '<circle cx="8" cy="8" r="4.8"/><path d="M4.6 11.4 11.4 4.6"/>',
    children: '<rect x="2" y="2" width="12" height="12" rx="2.2"/><rect x="5.2" y="5.2" width="5.6" height="5.6" rx="1"/>',
    links: '<circle cx="4" cy="11.5" r="2"/><circle cx="12" cy="4.5" r="2"/><path d="M5.6 10.1 10.4 5.9"/>',
    enter: '<path d="M2.5 8h8M7.5 4.5 11 8l-3.5 3.5"/><path d="M13.5 2.5v11"/>',
    close: '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>',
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
    path: '<circle cx="3" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="13" cy="8" r="1.4" fill="currentColor"/>',
  };
  (() => {
    const sprite = s("svg", { width: "0", height: "0", style: "position:absolute", "aria-hidden": "true" });
    sprite.innerHTML = Object.entries(ICONS)
      .map(([id, d]) => `<symbol id="i-${id}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</symbol>`)
      .join("");
    document.body.prepend(sprite);
  })();
  /** 图标；label 作为无障碍名称和悬停提示 */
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

  // ---------- 状态 ----------
  // state = { proj, view, pops: [{ kind: "part", id, tab, open: [节标题] } | { kind: "edge", view, edge }] }
  let state = { proj: DATA.projects[0].id, view: "root", pops: [] };
  const P = () => DATA.projects.find((p) => p.id === state.proj) || DATA.projects[0];
  const part = (id) => P().parts[id];
  const nameOf = (id) => (id === "root" ? P().name : (part(id)?.l1.name ?? id));
  const statusLabel = (id) => P().statuses.find((x) => x.id === id)?.label ?? id;
  const typeLabel = (id) => P().linkTypes.find((x) => x.id === id)?.label ?? id;

  function readHash() {
    try {
      const raw = decodeURIComponent(location.hash.slice(1));
      if (!raw) return;
      const st = JSON.parse(raw);
      if (st && DATA.projects.some((p) => p.id === st.proj)) state = { proj: st.proj, view: st.view || "root", pops: st.pops || [], ...(st.hover ? { hover: st.hover } : {}) };
      if (!P().views[state.view]) state.view = "root";
      state.pops = state.pops.filter((p) => (p.kind === "edge" ? P().views[p.view] : part(p.id)));
    } catch {
      /* 忽略坏的 hash */
    }
  }
  function setState(patch) {
    // hover 只用于截图（地址里带上就模拟悬停），任何操作都会清掉它
    const { hover: _drop, ...rest } = state;
    state = { ...rest, ...patch };
    try {
      history.replaceState(null, "", `#${encodeURIComponent(JSON.stringify(state))}`);
    } catch {
      /* 某些预览环境不允许改地址 */
    }
    render();
  }

  // ---------- 文字 ----------
  function edgeStatus(links) {
    const st = links.map((l) => l.status || "v1");
    if (st.every((x) => x === "never")) return "never";
    if (st.every((x) => x === "later" || x === "never")) return "later";
    return "v1";
  }
  function edgeText(e) {
    let items = e.labels;
    if (items.length > 2) {
      const by = new Map();
      for (const l of items) by.set(l.type, (by.get(l.type) || 0) + l.count);
      items = [...by].map(([type, count]) => ({ text: typeLabel(type), count }));
    }
    if (!e.rollup && e.count === 1) return items[0].text;
    const main = items.map((l) => `${l.text} ×${l.count}`).join("、");
    return e.rollup && e.direct > 0 ? `${main}，其中直接 ${e.direct}` : main;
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
  let current = null; // 当前用的布局
  let lastViewKey = ""; // 视图变了才播放进场动效
  let clickTimer = 0;
  /** 部件 id → 和它相连的线 id、对端 id（悬停联动高亮用） */
  let adjacency = new Map();

  const kindOf = (x) => x.kind;
  function card(x, role, box, index, focusMarks) {
    const hasView = !!P().views[x.id];
    const el = h(
      "div",
      {
        class: `card role-${role} st-${x.status || "none"} ${hasView ? "has-view" : ""}`,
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
        role === "ancestor" ? ico("up", "上级", "role-ico") : role === "external" ? ico("external", "外部部件", "role-ico") : null,
        kindIcon(kindOf(x), x.kindLabel),
        h("span", { class: "card-name" }, x.name),
        statusIcon(x.status),
      ),
      h("div", { class: "card-summary" }, x.summary),
      role === "child"
        ? h(
            "div",
            { class: "card-foot" },
            x.children ? h("span", { class: "stat", title: `子部件 ${x.children}` }, ico("children"), h("b", { class: "num" }, x.children)) : null,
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

  /** 按可用空间挑布局方向：能放得更大的那个 */
  function avail() {
    const cs = getComputedStyle(stage);
    return {
      w: stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2,
      h: stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 2,
    };
  }
  /** 缩放：整张图放进可视区；放不下时至少保证可读（桌面 0.85、手机 0.6），宁可滚动 */
  function scaleFor(L) {
    const a = avail();
    const floor = isMobile() ? 0.6 : 0.85;
    const fitAll = Math.min(1.3, a.w / L.width, a.h / L.height);
    return Math.max(fitAll, Math.min(floor, a.w / L.width));
  }
  /** 按可用空间挑布局方向：缩放后字更大的那个 */
  function pickLayout(v) {
    const all = Object.values(v.layouts || { RIGHT: v.layout });
    return all.reduce((best, L) => (scaleFor(L) > scaleFor(best) + 0.02 ? L : best));
  }

  function renderCanvas() {
    const v = P().views[state.view];
    const L = (current = pickLayout(v));
    const viewKey = `${state.proj}/${state.view}`;
    const entering = viewKey !== lastViewKey;
    lastViewKey = viewKey;
    nodes.replaceChildren();
    svg.replaceChildren();
    canvas.classList.toggle("entering", entering && !reduceMotion());
    canvas.style.width = `${L.width}px`;
    canvas.style.height = `${L.height}px`;
    svg.setAttribute("width", L.width);
    svg.setAttribute("height", L.height);
    svg.setAttribute("viewBox", `0 0 ${L.width} ${L.height}`);
    const defs = s("defs");
    for (const st of ["v1", "later", "never"]) {
      const m = s("marker", { id: `arrow-${st}`, viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto-start-reverse" });
      m.append(s("path", { d: "M0,1 L9,5 L0,9 z", class: `arrow st-${st}` }));
      defs.append(m);
    }
    // 滤镜区域用画布坐标：按包围盒算的话，水平或竖直的直线高度为 0，会整条消失
    const glow = s("filter", { id: "glow", filterUnits: "userSpaceOnUse", x: "0", y: "0", width: String(L.width), height: String(L.height) });
    glow.append(s("feGaussianBlur", { stdDeviation: "2.2", result: "b" }));
    const merge = s("feMerge");
    merge.append(s("feMergeNode", { in: "b" }), s("feMergeNode", { in: "SourceGraphic" }));
    glow.append(merge);
    defs.append(glow);
    svg.append(defs);

    adjacency = new Map();
    const adj = (id) => adjacency.get(id) || (adjacency.set(id, { edges: new Set(), peers: new Set() }), adjacency.get(id));

    if (L.frame) {
      const f = L.frame;
      const fx = v.focus;
      nodes.append(
        h(
          "div",
          {
            class: `frame st-${fx.status || "none"}`,
            style: { left: `${f.x}px`, top: `${f.y}px`, width: `${f.width}px`, height: `${f.height}px` },
            "data-id": v.id,
          },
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
    for (const x of v.externals.filter((e) => e.placement === "top")) nodes.append(card(x, "ancestor", L.nodes[x.id], i++));
    for (const c of v.children) nodes.append(card(c, "child", L.nodes[c.id], i++, marks.get(c.id)));
    for (const x of v.externals.filter((e) => e.placement !== "top")) nodes.append(card(x, "external", L.nodes[x.id], i++));

    for (const e of [...v.edges, ...v.externalEdges]) {
      const el = L.edges[e.id];
      if (!el || el.points.length < 2) continue;
      adj(e.source).edges.add(e.id);
      adj(e.target).edges.add(e.id);
      adj(e.source).peers.add(e.target);
      adj(e.target).peers.add(e.source);
      const st = edgeStatus(e.links);
      const d = el.points.map((p, k) => `${k ? "L" : "M"}${p.x},${p.y}`).join(" ");
      const g = s("g", { class: `edge st-${st} ${e.rollup ? "rollup" : "direct"} ${e.id.startsWith("x:") ? "external" : "internal"}`, "data-edge": e.id, "data-s": e.source, "data-t": e.target });
      g.append(s("path", { d, class: "edge-hit" }), s("path", { d, class: "edge-line", "marker-end": `url(#arrow-${st})` }), s("path", { d, class: "edge-flow" }));
      g.addEventListener("click", (ev) => (ev.stopPropagation(), openEdge(e.id)));
      g.addEventListener("mouseenter", () => highlightEdge(e));
      g.addEventListener("mouseleave", () => highlight(null));
      svg.append(g);
      if (el.label)
        nodes.append(
          h(
            "button",
            {
              class: `edge-label st-${st} ${e.rollup ? "rollup" : "direct"}`,
              style: { left: `${el.label.x}px`, top: `${el.label.y}px` },
              "data-edge": e.id,
              onclick: (ev) => (ev.stopPropagation(), openEdge(e.id)),
              onmouseenter: () => highlightEdge(e),
              onmouseleave: () => highlight(null),
            },
            edgeText(e),
          ),
        );
    }
    fit();
    canvas.classList.remove("focusing");
    if (state.hover) highlight(state.hover);
    const top = state.pops[state.pops.length - 1];
    for (const c of $$(".card", nodes)) c.classList.toggle("selected", top?.kind === "part" && c.dataset.id === top.id);
  }

  /** 悬停联动：相关的线和对端方框高亮，其余淡出 */
  function highlight(id) {
    canvas.classList.toggle("focusing", !!id);
    const a = id ? adjacency.get(id) : null;
    for (const el of $$("[data-edge]", canvas)) el.classList.toggle("hl", !!a && a.edges.has(el.dataset.edge));
    for (const el of $$(".card, .frame", canvas)) el.classList.toggle("hl", !!id && (el.dataset.id === id || (!!a && a.peers.has(el.dataset.id))));
  }
  function highlightEdge(e) {
    canvas.classList.add("focusing");
    for (const el of $$("[data-edge]", canvas)) el.classList.toggle("hl", el.dataset.edge === e.id);
    for (const el of $$(".card, .frame", canvas)) el.classList.toggle("hl", el.dataset.id === e.source || el.dataset.id === e.target);
  }

  function fit() {
    const L = current;
    const scale = scaleFor(L);
    canvas.style.transform = `scale(${scale})`;
    wrap.style.width = `${L.width * scale}px`;
    wrap.style.height = `${L.height * scale}px`;
  }

  // ---------- 面包屑 ----------
  let lastCrumbKey = "";
  function renderCrumbs() {
    const v = P().views[state.view];
    const path = ["root", ...v.breadcrumb.map((b) => b.id), ...(state.view === "root" ? [] : [state.view])];
    const crumbs = $(".crumbs");
    const key = JSON.stringify([state.proj, path, state.pops.map(popKey)]);
    const prev = lastCrumbKey ? JSON.parse(lastCrumbKey) : null;
    lastCrumbKey = key;
    crumbs.replaceChildren();
    const items = [];
    path.forEach((id, k) => {
      const last = k === path.length - 1 && state.pops.length === 0;
      items.push(
        h(
          "a",
          { class: `crumb ${last ? "current" : ""}`, tabindex: "0", title: id === "root" ? P().name : undefined, onclick: () => setState({ view: id, pops: [] }) },
          id === "root" ? ico("overview", `总览 · ${P().name}`, "home") : nameOf(id),
        ),
      );
    });
    state.pops.forEach((p, k) => {
      items.push(
        h(
          "a",
          { class: `crumb pop-crumb ${k === 0 ? "first-pop" : ""} ${k === state.pops.length - 1 ? "current" : ""}`, tabindex: "0", onclick: () => setState({ pops: state.pops.slice(0, k + 1) }) },
          popTitle(p),
        ),
      );
    });
    // 新出现的面包屑滑入
    const prevLen = prev ? prev[1].length + prev[2].length : 0;
    const samePrefix = prev && prev[0] === state.proj;
    items.forEach((el, k) => {
      if (k) crumbs.append(h("span", { class: `sep ${el.classList.contains("first-pop") ? "pop-sep" : ""}`, "aria-hidden": "true" }, el.classList.contains("first-pop") ? "" : "/"));
      if (!samePrefix || k >= prevLen) el.classList.add("crumb-in");
      crumbs.append(el);
    });
  }
  const popKey = (p) => (p.kind === "part" ? `p:${p.id}` : `e:${p.view}:${p.edge}`);
  const popTitle = (p) => {
    if (p.kind === "part") return nameOf(p.id);
    const e = findEdge(p.view, p.edge);
    return e ? `${nameOf(e.source)} → ${nameOf(e.target)}` : "连线";
  };
  const findEdge = (view, id) => {
    const v = P().views[view];
    return v && [...v.edges, ...v.externalEdges].find((e) => e.id === id);
  };

  // ---------- 浮窗 ----------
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
    setState({ pops });
  }
  const closeTop = () => setState({ pops: state.pops.slice(0, -1) });

  const other = (id, name) => h("a", { class: "link-other", tabindex: "0", onclick: () => openPart(id), onkeydown: (ev) => ev.key === "Enter" && openPart(id) }, name);
  const linkItem = (l, dir) =>
    h(
      "li",
      { class: `link st-${l.status || "v1"}${l.implicit ? " implicit" : ""}` },
      ico(dir === "out" ? "out" : dir === "in" ? "in" : "self", dir === "out" ? "出去" : dir === "in" ? "进来" : "自身关系", "dir"),
      h("span", { class: "link-text" }, l.display),
      dir === "self" ? null : other(l.other, l.otherName),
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

  function group(icon, label, count, items) {
    if (!items.length) return null;
    return h("section", { class: "group" }, h("h4", { title: label }, ico(icon, label), h("span", {}, label), h("b", { class: "num" }, count)), h("ul", { class: "links" }, items));
  }

  function partPop(p, isTop) {
    const d = part(p.id);
    const x = d.l1;
    const hasView = !!P().views[p.id] && p.id !== state.view;
    const tabs = [
      ["summary", "info", "概要", null],
      ["links", "links", "连接", x.outgoing.length + x.incoming.length + x.selfLinks.length],
      ["body", "doc", "正文", d.sections.length],
    ];
    if (d.matrix) tabs.push(["matrix", "rule", "矩阵", null]);
    const body = h("div", { class: "pop-body", "data-tab": p.tab });
    if (p.tab === "summary") {
      const tags = x.tags || [];
      put(body, 
        x.breadcrumb.length ? h("div", { class: "where" }, ico("path", "位置"), [...x.breadcrumb.map((b) => b.name), x.name].join(" / ")) : null,
        h(
          "div",
          { class: "stats" },
          h("div", { class: "stat-big", title: "子部件" }, ico("children", "子部件"), h("b", { class: "num" }, x.childList.length)),
          h("div", { class: "stat-big", title: "子树内的连接" }, ico("links", "子树内的连接"), h("b", { class: "num" }, x.internalLinks), h("small", {}, "内")),
          h("div", { class: "stat-big", title: "对外的连接" }, ico("external", "对外的连接"), h("b", { class: "num" }, x.externalLinks), h("small", {}, "外")),
        ),
        x.childList.length
          ? h("div", { class: "chips" }, x.childList.map((c) => h("button", { class: `chip st-${c.status || "none"}`, onclick: () => openPart(c.id) }, kindIcon(c.kind, c.kindLabel), c.name, statusIcon(c.status))))
          : null,
        tags.length ? h("div", { class: "chips tags" }, tags.map((t) => h("span", { class: "chip tag" }, ico("tag"), t))) : null,
        group("self", "自身关系", x.selfLinks.length, x.selfLinks.map((l) => linkItem(l, "self"))),
      );
    } else if (p.tab === "links") {
      put(body, 
        group("out", "出去", x.outgoing.length, x.outgoing.map((l) => linkItem(l, "out"))),
        group("in", "进来", x.incoming.length, x.incoming.map((l) => linkItem(l, "in"))),
        group("self", "自身关系", x.selfLinks.length, x.selfLinks.map((l) => linkItem(l, "self"))),
      );
      if (!body.childElementCount) put(body, h("p", { class: "empty" }, "—"));
    } else if (p.tab === "body") {
      if (!d.sections.length) put(body, h("p", { class: "empty" }, "—"));
      for (const sec of d.sections) {
        const key = sec.heading || "（开头）";
        const open = (p.open || []).includes(key);
        const chars = x.sections.find((z) => z.heading === sec.heading)?.chars ?? 0;
        put(body, 
          h(
            "section",
            { class: `sec ${open ? "open" : ""}` },
            h(
              "button",
              { class: "sec-head", "aria-expanded": String(open), onclick: () => updateTop({ open: open ? p.open.filter((k) => k !== key) : [...(p.open || []), key] }), disabled: !isTop },
              ico("chev", null, "chev"),
              h("span", { class: "sec-title" }, key),
              h("span", { class: "num sec-len" }, `${chars} 字`),
            ),
            open ? h("div", { class: "md", html: markdown(sec.text) }) : null,
          ),
        );
      }
    } else if (p.tab === "matrix" && d.matrix) {
      const m = d.matrix;
      const cell = (r, c) => m.cells.find((z) => z.row === r && z.col === c);
      put(body, 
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
        hasView
          ? h("button", { class: "btn primary enter-btn", onclick: () => enterView(p.id), disabled: !isTop }, ico("enter"), "进入", x.childList.length ? h("b", { class: "num" }, x.childList.length) : null)
          : null,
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
          h("div", { class: "stat-big", title: "连接条数" }, ico("links", "连接条数"), h("b", { class: "num" }, e.count)),
          h("div", { class: "stat-big", title: "两端正好是这两个方框的直接连接" }, ico("out", "直接连接"), h("b", { class: "num" }, e.direct), h("small", {}, "直接")),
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
              other(l.from, nameOf(l.from)),
              h("span", { class: "link-text" }, l.text),
              other(l.to, nameOf(l.to)),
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
          class: `pop ${isTop ? "top" : "under"} ${p.kind === "part" && p.tab === "matrix" ? "wide" : ""} pop-${p.kind} ${isNew ? "pop-in" : ""} ${tabChanged ? "tab-in" : ""}`,
          style: { "--k": k, "--depth": n - 1 - k, zIndex: 10 + k },
          role: "dialog",
          "aria-label": popTitle(p),
          onclick: (ev) => {
            const a = ev.target.closest(".mention");
            if (a) openPart(a.dataset.id);
            else if (!isTop) setState({ pops: state.pops.slice(0, k + 1) });
          },
        },
        h("div", { class: "grabber", "aria-hidden": "true" }),
        h(
          "div",
          { class: "pop-bar" },
          k > 0 ? h("button", { class: "icon-btn", onclick: (ev) => (ev.stopPropagation(), setState({ pops: state.pops.slice(0, k) })), title: "返回上一层", "aria-label": "返回上一层" }, ico("back")) : null,
          n > 1 ? h("span", { class: "depth", "aria-hidden": "true" }, state.pops.map((_, j) => h("i", { class: j === k ? "on" : "" }))) : h("span", { class: "depth" }),
          h("button", { class: "icon-btn close", onclick: (ev) => (ev.stopPropagation(), setState({ pops: state.pops.slice(0, k) })), title: "关闭（Esc）", "aria-label": "关闭" }, ico("close")),
        ),
        ...(p.kind === "part" ? partPop(p, isTop) : edgePop(p)),
      );
      layer.append(el);
    });
    prevPops = state.pops.map((p) => ({ key: popKey(p), tab: p.tab }));
    // 手机上浮窗是底部抽屉，加一层遮罩，点遮罩关闭全部
    $(".scrim").classList.toggle("on", n > 0);
  }

  function renderProjectPick() {
    const sel = $("#project");
    if (!sel.options.length) for (const p of DATA.projects) sel.append(h("option", { value: p.id }, p.name));
    sel.value = state.proj;
  }

  function render() {
    renderProjectPick();
    const top = state.pops[state.pops.length - 1];
    // 有浮窗时画布让出右边，图不被盖住（手机上是底部抽屉，不让）
    document.body.classList.toggle("has-pops", state.pops.length > 0);
    document.body.classList.toggle("has-wide-pop", top?.kind === "part" && top.tab === "matrix");
    renderPops();
    renderCanvas();
    renderCrumbs();
  }

  $("#project").addEventListener("change", (ev) => setState({ proj: ev.target.value, view: "root", pops: [] }));
  stage.addEventListener("click", () => state.pops.length && setState({ pops: [] }));
  $(".scrim").addEventListener("click", () => setState({ pops: [] }));
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && state.pops.length) closeTop();
  });
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      lastViewKey = `${state.proj}/${state.view}`;
      renderCanvas();
    }, 80);
  });
  window.addEventListener("hashchange", () => {
    readHash();
    render();
  });
  readHash();
  render();
})();
