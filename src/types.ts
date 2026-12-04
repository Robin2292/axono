// 数据结构：对应 docs/格式规范.md v0.2

export interface StatusDef {
  id: string;
  label: string;
}

/** 清单条目：一句问题，或引用另一个类型的清单（§9） */
export type ChecklistItem = string | { run: string; for_each: string };

export interface KindDef {
  id: string;
  label: string;
  /** 允许的父部件类型；`root` 表示顶层。不写表示不限制 */
  allowed_parents?: string[];
  required_fields?: string[];
  required_sections?: string[];
  checklist?: ChecklistItem[];
}

export interface LinkTypeDef {
  id: string;
  label: string;
  inverse?: string;
  values?: string[];
}

export interface ProjectConfig {
  spec: string;
  name: string;
  language?: string;
  statuses: StatusDef[];
  kinds: KindDef[];
  link_types: LinkTypeDef[];
  checklist_global: ChecklistItem[];
  /** 原始 YAML，额外字段原样保留 */
  raw: Record<string, unknown>;
}

export interface Section {
  /** 标题文字（不含 `## `）；第一个标题之前的内容用空字符串 */
  heading: string;
  /** 本节正文（不含标题行） */
  text: string;
  /** 字数：去掉空白后的字符数 */
  chars: number;
}

export interface MatrixDef {
  rows: string;
  cols: string;
  link_type: string;
  /** 空白格的含义；写了就表示空白是有意的（§7.6） */
  blank?: string;
}

export interface Link {
  /** 稳定编号：`<发起方 id>#<在 links 里的序号>` */
  key: string;
  from: string;
  to: string;
  type: string;
  label?: string;
  value?: string;
  card?: string;
  status?: string;
  note?: string;
  /** 其他字段，原样保留 */
  extra: Record<string, unknown>;
  /** 由 matrix 推出的隐含连接（规则部件 → 行 / 列集合），不写在文件里 */
  implicit?: boolean;
  /** 隐含连接：规则的矩阵用这个集合做行、列，还是行和列 */
  matrixSide?: "rows" | "cols" | "both";
}

export interface Part {
  id: string;
  name?: string;
  kind: string;
  parent?: string;
  summary: string;
  status?: string;
  order?: number;
  tags: string[];
  links: Link[];
  matrix?: MatrixDef;
  /** 全部 YAML 字段，原样 */
  fields: Record<string, unknown>;
  body: string;
  sections: Section[];
  /** 正文里的 [[id]] 提及 */
  mentions: string[];
  /** 相对项目根的路径 */
  file: string;
  /** 文件内容的 sha256 */
  hash: string;
}

export type Severity = "error" | "warning";

export interface Issue {
  severity: Severity;
  /** 机器可读的规则编号，例如 `parent-cycle` */
  code: string;
  message: string;
  file?: string;
  part?: string;
}

/** 项目：解析之后的全部内容（可能带解析阶段发现的问题） */
export interface Project {
  root: string;
  config: ProjectConfig;
  /** 按 id 索引；id 重复时只保留第一个 */
  parts: Map<string, Part>;
  /** 所有被解析出的部件（含 id 重复的） */
  allParts: Part[];
  /** 解析阶段的问题（YAML 错误、缺少 frontmatter 等） */
  parseIssues: Issue[];
  /** 配置文件的哈希 */
  configHash: string;
  /** 实际读到的配置文件名：axono.yaml，或者兼容旧名字 partscope.yaml */
  configFile: string;
}
