// 极简 markdown（正文 L2）：表格、列表、标题、引用、代码、[[提及]]。先转义再加标签，不会注入 HTML
const esc = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderMarkdown(src: string, exists: (id: string) => boolean): string {
  function inline(t: string) {
  return esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_: string, id: string, alias?: string) =>
      exists(id) ? `<a class="mention" data-id="${esc(id)}" tabindex="0">${esc(alias || id)}</a>` : `<span class="mention missing">${esc(alias || id)}</span>`,
    )
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<span class="ext-link" title="$2">$1</span>');
}
function markdown(src: string) {
  const lines = src.split("\n");
  const out: string[] = [];
  let i = 0;
  const isTable = (k: number) => /^\s*\|/.test(lines[k] || "") && /^\s*\|?\s*:?-{2,}/.test(lines[k + 1] || "");
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*$/.test(l)) {
      i++;
      continue;
    }
    if (/^```/.test(l)) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
    } else if (isTable(i)) {
      const head = cells(l);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(
        `<div class="md-table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
    } else if (/^#{1,6}\s/.test(l)) {
      const n = Math.min(6, (l.match(/^#+/)?.[0].length ?? 1) + 2);
      out.push(`<h${n}>${inline(l.replace(/^#+\s*/, ""))}</h${n}>`);
      i++;
    } else if (/^\s*([-*]|\d+\.)\s/.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/, ""));
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((x: string) => `<li>${inline(x)}</li>`).join("")}</${tag}>`);
    } else if (/^>\s?/.test(l)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${inline(buf.join(" "))}</blockquote>`);
    } else {
      const buf: string[] = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !isTable(i) && !/^(#{1,6}\s|```|>|\s*([-*]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]);
      out.push(`<p>${inline(buf.join("\n")).replace(/\n/g, "<br>")}</p>`);
    }
  }
  return out.join("");
}

  return markdown(src);
}
