// 校验：规范 §8 的全部错误和警告（只读）
import path from "node:path";
import { err, warn } from "./parse.js";
import { Model } from "./model.js";
import type { Issue, Part, Project } from "./types.js";
import { textWidth } from "./text.js";
import { matrixData } from "./views.js";

export { textWidth };

/** 配置里 id 的规则（§3.1） */
export const CONFIG_ID_RE = /^[a-z0-9-]+$/;
/** 部件 id 的规则（§4.1）：允许中文、英文、数字、`-`、`_` */
export const PART_ID_RE = /^[\p{L}\p{N}\p{M}_-]+$/u;
const PART_ID_FORBIDDEN = /[\s/\\#?:|[\]]/u;

/** summary 上限：汉字等宽字符算 2，其余算 1，合计不超过 120（= 60 个汉字或 120 个字符） */
export const SUMMARY_MAX_WIDTH = 120;

/** `S:T`，每侧 `min..max` 或单个数字；max 可以是 `n` */
export const CARD_SIDE_RE = /^(\d+)(?:\.\.(\d+|n))?$/;
export function validCard(card: string): boolean {
  const sides = card.split(":");
  if (sides.length !== 2) return false;
  return sides.every((s) => {
    const m = CARD_SIDE_RE.exec(s.trim());
    if (!m) return false;
    // 单个数字 k 是 k..k 的简写，max 必须是正整数
    if (m[2] === undefined) return Number(m[1]) > 0;
    if (m[2] === "n") return true;
    return Number(m[2]) > 0 && Number(m[2]) >= Number(m[1]);
  });
}

export interface CheckResult {
  errors: Issue[];
  warnings: Issue[];
}

export function checkProject(project: Project): CheckResult {
  const issues: Issue[] = [...project.parseIssues];
  const { config } = project;
  const C = project.configFile;

  // ---------- 配置 ----------
  const raw = config.raw;
  if (project.configHash !== "" || Object.keys(raw).length > 0) {
    if (!Array.isArray(raw.kinds) || config.kinds.length === 0)
      issues.push(err("config-required", "配置缺少 `kinds`（至少一种）", C));
    if (!Array.isArray(raw.link_types) || config.link_types.length === 0)
      issues.push(err("config-required", "配置缺少 `link_types`（至少一种）", C));
  }
  const checkConfigIds = (what: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (id === "") issues.push(err("config-id-invalid", `${what} 有一项缺少 id`, C));
      else if (id === "root") issues.push(err("config-id-invalid", `${what} 的 id 不能用保留字 root`, C));
      else if (!CONFIG_ID_RE.test(id))
        issues.push(err("config-id-invalid", `${what} 的 id「${id}」不合法：只能用小写英文字母、数字和短横线`, C));
      if (seen.has(id)) issues.push(err("config-id-duplicate", `${what} 的 id「${id}」重复`, C));
      seen.add(id);
    }
  };
  checkConfigIds("statuses", config.statuses.map((s) => s.id));
  checkConfigIds("kinds", config.kinds.map((k) => k.id));
  checkConfigIds("link_types", config.link_types.map((t) => t.id));
  const kindIds = new Set(config.kinds.map((k) => k.id));
  const statusIds = new Set(config.statuses.map((s) => s.id));
  for (const k of config.kinds) {
    for (const ap of k.allowed_parents ?? [])
      if (ap !== "root" && !kindIds.has(ap))
        issues.push(err("config-kind-undefined", `类型「${k.id}」的 allowed_parents 引用了未定义的类型「${ap}」`, C));
    for (const item of k.checklist ?? [])
      if (typeof item !== "string" && !kindIds.has(item.run))
        issues.push(err("config-kind-undefined", `类型「${k.id}」的清单引用了未定义的类型「${item.run}」`, C));
  }

  // ---------- 部件 ----------
  const model = new Model(project);
  const byId = new Map<string, Part[]>();
  for (const p of project.allParts) {
    if (!byId.has(p.id)) byId.set(p.id, []);
    byId.get(p.id)!.push(p);
  }
  for (const [id, list] of byId)
    if (id !== "" && list.length > 1)
      for (const p of list)
        issues.push(err("id-duplicate", `id「${id}」重复：${list.map((x) => x.file).join("、")}`, p.file, id));

  const linkTypes = new Map(config.link_types.map((t) => [t.id, t]));
  const incoming = new Map<string, number>();
  for (const l of model.links) if (l.from !== l.to) incoming.set(l.to, (incoming.get(l.to) ?? 0) + 1);

  for (const p of project.allParts) {
    const f = p.file;
    const id = p.id;
    // id
    if (id === "") issues.push(err("field-missing", "缺少必需字段 `id`", f));
    else if (id === "root") issues.push(err("id-invalid", "id 不能用保留字 root", f, id));
    else if (id.startsWith(".") || PART_ID_FORBIDDEN.test(id) || !PART_ID_RE.test(id))
      issues.push(err("id-invalid", `id「${id}」不合法：只允许中文、英文、数字、- 和 _`, f, id));
    if (id !== "" && path.posix.basename(f, ".md") !== id)
      issues.push(warn("filename-mismatch", `文件名「${path.posix.basename(f)}」和 id「${id}」不一致`, f, id));

    // 必需字段
    if (p.kind === "") issues.push(err("field-missing", "缺少必需字段 `kind`", f, id));
    if (p.summary === "") issues.push(err("field-missing", "缺少必需字段 `summary`", f, id));
    const kind = config.kinds.find((k) => k.id === p.kind);
    if (p.kind !== "" && !kind) issues.push(err("kind-undefined", `类型「${p.kind}」没有在配置里定义`, f, id));
    if (kind) {
      for (const field of kind.required_fields ?? []) {
        const v = p.fields[field];
        if (v === undefined || v === null || v === "")
          issues.push(err("field-missing", `类型「${kind.id}」要求字段 \`${field}\``, f, id));
      }
      const heads = new Set(p.sections.map((s) => s.heading));
      for (const sec of kind.required_sections ?? [])
        if (!heads.has(sec))
          issues.push(warn("section-missing", `类型「${kind.id}」要求正文小节「## ${sec}」`, f, id));
    }
    if (p.status !== undefined && !statusIds.has(p.status))
      issues.push(err("status-undefined", `状态「${p.status}」没有在配置里定义`, f, id));
    if (textWidth(p.summary) > SUMMARY_MAX_WIDTH)
      issues.push(warn("summary-too-long", `summary 超长（最多 60 个汉字或 120 个字符）`, f, id));

    // parent
    if (p.parent !== undefined) {
      if (p.parent === "root") {
        issues.push(err("parent-missing", "parent 不能写 root；顶层部件不写 parent", f, id));
      } else if (!project.parts.has(p.parent)) {
        issues.push(err("parent-missing", `parent「${p.parent}」不存在`, f, id));
      } else if (project.parts.get(id) === p && model.inCycle(id) && isOnCycle(project, id)) {
        issues.push(err("parent-cycle", `parent 成环：${cyclePath(project, id).join(" → ")}`, f, id));
      }
    }
    if (kind?.allowed_parents && kind.allowed_parents.length > 0) {
      const parentKind = p.parent === undefined ? "root" : project.parts.get(p.parent)?.kind;
      if (parentKind !== undefined && !kind.allowed_parents.includes(parentKind))
        issues.push(
          err(
            "parent-not-allowed",
            `类型「${kind.id}」的父部件只能是 ${kind.allowed_parents.join(" / ")}，现在是 ${p.parent === undefined ? "顶层（root）" : `「${p.parent}」（${parentKind}）`}`,
            f,
            id,
          ),
        );
    }

    // 连接
    const seenLinks = new Set<string>();
    p.links.forEach((l, i) => {
      const where = `links 第 ${i + 1} 项`;
      if (l.to === "") issues.push(err("field-missing", `${where} 缺少 \`to\``, f, id));
      else if (!project.parts.has(l.to)) issues.push(err("link-target-missing", `${where} 指向不存在的部件「${l.to}」`, f, id));
      const lt = linkTypes.get(l.type);
      if (l.type === "") issues.push(err("field-missing", `${where} 缺少 \`type\``, f, id));
      else if (!lt) issues.push(err("link-type-undefined", `${where} 的连接类型「${l.type}」没有在配置里定义`, f, id));
      if (l.status !== undefined && !statusIds.has(l.status))
        issues.push(err("status-undefined", `${where} 的状态「${l.status}」没有在配置里定义`, f, id));
      if (l.card !== undefined && !validCard(l.card))
        issues.push(err("card-invalid", `${where} 的 card「${l.card}」格式不对，应写成 "S:T"，每侧 min..max（如 "0..n:1"）`, f, id));
      if (l.value !== undefined && lt) {
        if (!lt.values) issues.push(err("value-invalid", `${where}：连接类型「${lt.id}」没有定义 values，不能带 value`, f, id));
        else if (!lt.values.includes(l.value))
          issues.push(err("value-invalid", `${where} 的 value「${l.value}」不在「${lt.id}」的取值 ${lt.values.join(" / ")} 里`, f, id));
      }
      const dupKey = JSON.stringify([l.to, l.type, l.label ?? null]);
      if (seenLinks.has(dupKey))
        issues.push(err("link-duplicate", `${where} 重复：to「${l.to}」+ type「${l.type}」+ label「${l.label ?? ""}」已经写过`, f, id));
      seenLinks.add(dupKey);
    });

    // 矩阵
    if (p.matrix) {
      const m = p.matrix;
      for (const [field, ref] of [["rows", m.rows], ["cols", m.cols]] as const) {
        if (ref === "") issues.push(err("matrix-invalid", `matrix 缺少 \`${field}\``, f, id));
        else if (!project.parts.has(ref)) issues.push(err("matrix-invalid", `matrix.${field} 引用的部件「${ref}」不存在`, f, id));
      }
      if (m.link_type === "") issues.push(err("matrix-invalid", "matrix 缺少 `link_type`", f, id));
      else if (!linkTypes.has(m.link_type))
        issues.push(err("matrix-invalid", `matrix.link_type「${m.link_type}」没有在配置里定义`, f, id));
      if (project.parts.has(m.rows) && project.parts.has(m.cols) && linkTypes.has(m.link_type)) {
        const md = matrixData(model, p);
        if (md && md.rows.length > 0 && md.cols.length > 0 && m.blank === undefined) {
          const empty = md.cells.filter((c) => c.links.length === 0);
          if (empty.length > 0)
            issues.push(
              warn(
                "matrix-empty-cell",
                `矩阵有 ${empty.length} 个空格（共 ${md.rows.length * md.cols.length} 格），没有写 matrix.blank 说明空白的含义，例如 ${empty
                  .slice(0, 3)
                  .map((c) => `${c.row} × ${c.col}`)
                  .join("、")}`,
                f,
                id,
              ),
            );
        }
      }
    }

    // 提及
    for (const m of p.mentions)
      if (!project.parts.has(m)) issues.push(warn("mention-missing", `正文提及的「[[${m}]]」不存在`, f, id));

    // 孤立：没有父部件、没有子部件、没有任何连接
    if (
      id !== "" &&
      project.parts.get(id) === p &&
      p.parent === undefined &&
      model.childrenOf(id).length === 0 &&
      model.outgoing(id).filter((l) => l.to !== id).length === 0 &&
      (incoming.get(id) ?? 0) === 0
    )
      issues.push(warn("orphan", "孤立部件：没有父部件、子部件，也没有和别的部件连接", f, id));
  }

  const sorted = issues.sort((a, b) => (a.file ?? "").localeCompare(b.file ?? "") || a.code.localeCompare(b.code));
  return {
    errors: sorted.filter((i) => i.severity === "error"),
    warnings: sorted.filter((i) => i.severity === "warning"),
  };
}

/** id 自己是否在环上（而不只是祖先链进入了环） */
function isOnCycle(project: Project, id: string): boolean {
  return cyclePath(project, id).length > 0;
}

function cyclePath(project: Project, id: string): string[] {
  const chain = [id];
  let cur = project.parts.get(id)?.parent;
  while (cur !== undefined && project.parts.has(cur)) {
    chain.push(cur);
    if (cur === id) return chain;
    if (chain.length > project.parts.size + 1) return [];
    cur = project.parts.get(cur)?.parent;
  }
  return [];
}
