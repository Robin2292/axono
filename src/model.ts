// 模型：父子树、祖先、子树、全部连接。对成环的 parent 做防护（成环由 check 报错）
import type { Link, Part, Project } from "./types.js";

/** 根视图用的虚拟 id（`root` 是保留字，不会和部件冲突） */
export const ROOT = "root";

/** 隐含连接的类型 id：规则部件 → 矩阵的行 / 列集合（§7.6）。`matrix` 只在这里使用，不需要在配置里定义 */
export const MATRIX_LINK_TYPE = "matrix";
/** 隐含连接的显示文字：不用"矩阵行 / 列"这类术语，直接说"这张表的行来自哪里" */
export const MATRIX_TYPE_LABEL = "表格的行 / 列";
const MATRIX_SIDE_TEXT = { rows: "行", cols: "列", both: "行和列" } as const;
/** 正向（规则 → 集合）："行：属性"；反向（集合这一侧）："用本部件做行的表"，后面跟表名，如"用本部件做行的表 栖息偏好" */
export const matrixLinkText = (side: keyof typeof MATRIX_SIDE_TEXT, target: string) => `${MATRIX_SIDE_TEXT[side]}：${target}`;
const matrixInverseText = (side: keyof typeof MATRIX_SIDE_TEXT) => `用本部件做${MATRIX_SIDE_TEXT[side]}的表`;

export class Model {
  readonly project: Project;
  readonly parts: Map<string, Part>;
  /** 父部件 id → 直接子部件（已排序）；顶层部件在 ROOT 下 */
  readonly children = new Map<string, Part[]>();
  /** 所有指向存在部件的连接 */
  readonly links: Link[] = [];
  /** 每个部件的有效父部件（parent 不存在或成环时视为顶层） */
  private readonly effParent = new Map<string, string>();

  constructor(project: Project) {
    this.project = project;
    this.parts = project.parts;
    for (const p of this.parts.values()) {
      const par = p.parent && this.parts.has(p.parent) && !this.inCycle(p.id) ? p.parent : ROOT;
      this.effParent.set(p.id, par);
      if (!this.children.has(par)) this.children.set(par, []);
      this.children.get(par)!.push(p);
    }
    for (const list of this.children.values()) list.sort(compareParts);
    for (const p of this.parts.values())
      for (const l of p.links) if (this.parts.has(l.to) && this.parts.has(l.from)) this.links.push(l);
    // §7.6：规则部件和行、列集合之间的关系由 matrix 推出，作为隐含连接参与汇总和影响范围
    for (const p of this.parts.values()) {
      if (!p.matrix) continue;
      // 行和列是同一个集合时（如属性 × 属性）只推出一条"行和列"
      const same = p.matrix.rows === p.matrix.cols;
      for (const side of same ? (["both"] as const) : (["rows", "cols"] as const)) {
        const to = side === "both" ? p.matrix.rows : p.matrix[side];
        if (!this.parts.has(to)) continue;
        this.links.push({
          key: `${p.id}#matrix:${side}`,
          from: p.id,
          to,
          type: MATRIX_LINK_TYPE,
          label: matrixLinkText(side, this.displayName(to)),
          extra: {},
          implicit: true,
          matrixSide: side,
        });
      }
    }
  }

  /** 沿 parent 往上走是否会回到自己或进入一个环 */
  inCycle(id: string): boolean {
    const seen = new Set<string>();
    let cur: string | undefined = id;
    while (cur !== undefined) {
      if (seen.has(cur)) return true;
      seen.add(cur);
      const p = this.parts.get(cur);
      cur = p?.parent && this.parts.has(p.parent) ? p.parent : undefined;
    }
    return false;
  }

  parentOf(id: string): string {
    return this.effParent.get(id) ?? ROOT;
  }

  childrenOf(id: string): Part[] {
    return this.children.get(id) ?? [];
  }

  /** 从顶层到 id 的祖先链（不含 id 自己、不含 ROOT） */
  ancestors(id: string): string[] {
    const out: string[] = [];
    let cur = this.parentOf(id);
    while (cur !== ROOT) {
      out.unshift(cur);
      cur = this.parentOf(cur);
    }
    return out;
  }

  /** a 是否在 p 的子树内（含 p 自己）。p 为 ROOT 时总是 true */
  inSubtree(a: string, p: string): boolean {
    if (p === ROOT) return true;
    let cur = a;
    while (cur !== ROOT) {
      if (cur === p) return true;
      cur = this.parentOf(cur);
    }
    return false;
  }

  /** a 在 p 的哪个直接子部件的子树里；a 不在 p 的严格子树内时返回 undefined */
  childContaining(a: string, p: string): string | undefined {
    let cur = a;
    while (cur !== ROOT) {
      const par = this.parentOf(cur);
      if (par === p) return cur;
      cur = par;
    }
    return undefined;
  }

  /** p 的全部子孙（不含 p） */
  descendants(p: string): string[] {
    const out: string[] = [];
    const walk = (id: string) => {
      for (const c of this.childrenOf(id)) {
        out.push(c.id);
        walk(c.id);
      }
    };
    walk(p);
    return out;
  }

  outgoing(id: string): Link[] {
    return this.links.filter((l) => l.from === id);
  }
  incoming(id: string): Link[] {
    return this.links.filter((l) => l.to === id);
  }

  displayName(id: string): string {
    if (id === ROOT) return this.project.config.name || ROOT;
    const p = this.parts.get(id);
    return p?.name ?? id;
  }

  linkTypeLabel(type: string): string {
    if (type === MATRIX_LINK_TYPE) return MATRIX_TYPE_LABEL;
    return this.project.config.link_types.find((t) => t.id === type)?.label ?? type;
  }

  /** 连接的正向显示文字：label 优先，否则类型的 label */
  linkText(l: Link): string {
    return l.label ?? this.linkTypeLabel(l.type);
  }

  /** 连接的反向显示文字：类型的 inverse；写了 label 时为 `inverse：label` */
  inverseText(l: Link): string {
    if (l.implicit) return matrixInverseText(l.matrixSide ?? "rows");
    const t = this.project.config.link_types.find((x) => x.id === l.type);
    const inv = t?.inverse ?? `被${t?.label ?? l.type}`;
    return l.label ? `${inv}：${l.label}` : inv;
  }
}

export function compareParts(a: Part, b: Part): number {
  const oa = a.order ?? Number.POSITIVE_INFINITY;
  const ob = b.order ?? Number.POSITIVE_INFINITY;
  if (oa !== ob) return oa < ob ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
