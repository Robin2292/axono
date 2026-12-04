// 解析：axono.yaml + parts/**/*.md → Project（规范 §2–§4）
import { createHash } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import type {
  ChecklistItem,
  Issue,
  KindDef,
  Link,
  LinkTypeDef,
  MatrixDef,
  Part,
  Project,
  ProjectConfig,
  Section,
  StatusDef,
} from "./types.js";

export const CONFIG_FILE = "axono.yaml";
/** 改名前的配置文件名：找不到 axono.yaml 时仍然读它，并给出改名警告 */
export const LEGACY_CONFIG_FILE = "partscope.yaml";
/** 配置文件名（新名字优先） */
export const CONFIG_FILES = [CONFIG_FILE, LEGACY_CONFIG_FILE] as const;
export const PARTS_DIR = "parts";

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** 标量转字符串；对象、列表、null 返回 undefined */
function scalar(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return undefined;
}

// ---------- 配置 ----------

export function parseConfig(text: string, file: string = CONFIG_FILE): { config: ProjectConfig; issues: Issue[] } {
  const issues: Issue[] = [];
  let raw: Record<string, unknown> = {};
  try {
    const data = parseYaml(text);
    if (isObj(data)) raw = data;
    else issues.push(err("config-invalid", `${file} 不是一个 YAML 对象`, file));
  } catch (e) {
    issues.push(err("config-yaml", `${file} YAML 解析失败：${(e as Error).message}`, file));
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
  const strList = (v: unknown) => (Array.isArray(v) ? v.map(scalar).filter((s): s is string => s !== undefined) : undefined);

  const statuses: StatusDef[] = list(raw.statuses).map((s) => ({
    id: scalar(s.id) ?? "",
    label: scalar(s.label) ?? scalar(s.id) ?? "",
  }));
  const kinds: KindDef[] = list(raw.kinds).map((k) => ({
    id: scalar(k.id) ?? "",
    label: scalar(k.label) ?? scalar(k.id) ?? "",
    allowed_parents: strList(k.allowed_parents),
    required_fields: strList(k.required_fields),
    required_sections: strList(k.required_sections),
    checklist: parseChecklist(k.checklist),
  }));
  const link_types: LinkTypeDef[] = list(raw.link_types).map((t) => ({
    id: scalar(t.id) ?? "",
    label: scalar(t.label) ?? scalar(t.id) ?? "",
    inverse: scalar(t.inverse),
    values: strList(t.values),
  }));
  return {
    config: {
      spec: scalar(raw.spec) ?? "",
      name: scalar(raw.name) ?? "",
      language: scalar(raw.language),
      statuses,
      kinds,
      link_types,
      checklist_global: parseChecklist(raw.checklist_global) ?? [],
      raw,
    },
    issues,
  };
}

function parseChecklist(v: unknown): ChecklistItem[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: ChecklistItem[] = [];
  for (const item of v) {
    if (typeof item === "string") out.push(item);
    else if (isObj(item) && scalar(item.run)) out.push({ run: scalar(item.run)!, for_each: scalar(item.for_each) ?? "" });
  }
  return out;
}

// ---------- 部件文件 ----------

const FM_RE = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function splitFrontmatter(text: string): { yaml: string; body: string } | null {
  const m = FM_RE.exec(text);
  if (!m) return null;
  return { yaml: m[1], body: text.slice(m[0].length) };
}

/** 按二级标题（`## `）切分正文；代码块里的 `##` 不算 */
export function parseSections(body: string): Section[] {
  const lines = body.split(/\r?\n/);
  const sections: Section[] = [];
  let heading = "";
  let buf: string[] = [];
  let fence: string | null = null;
  const flush = (force: boolean) => {
    const text = buf.join("\n").replace(/^\n+|\s+$/g, "");
    if (force || text.length > 0) sections.push({ heading, text, chars: countChars(text) });
  };
  let started = false;
  for (const line of lines) {
    const f = /^\s*(```|~~~)/.exec(line);
    if (f) {
      if (fence === null) fence = f[1];
      else if (f[1] === fence) fence = null;
    }
    const h = fence === null ? /^##[ \t]+(.+?)[ \t#]*$/.exec(line) : null;
    if (h) {
      flush(started);
      heading = h[1].trim();
      buf = [];
      started = true;
    } else {
      buf.push(line);
    }
  }
  flush(started);
  return sections;
}

export function countChars(text: string): number {
  return text.replace(/\s+/g, "").length;
}

/** 正文里的 `[[id]]`、`[[id|显示文字]]`、`[[id#小节]]`；代码块里的不算 */
export function parseMentions(body: string): string[] {
  const noCode = body.replace(/(```|~~~)[\s\S]*?\1/g, "").replace(/`[^`\n]*`/g, "");
  const out = new Set<string>();
  for (const m of noCode.matchAll(/\[\[([^\[\]|#\n]+?)(?:[|#][^\]\n]*)?\]\]/g)) out.add(m[1].trim());
  return [...out];
}

const KNOWN_LINK_FIELDS = new Set(["to", "type", "label", "value", "card", "status", "note"]);

export function parsePartFile(
  file: string,
  text: string,
): { part?: Part; issues: Issue[] } {
  const issues: Issue[] = [];
  const fm = splitFrontmatter(text);
  if (!fm) {
    issues.push(err("frontmatter-missing", "文件开头没有 YAML（--- ... ---）", file));
    return { issues };
  }
  let data: unknown;
  try {
    data = parseYaml(fm.yaml);
  } catch (e) {
    issues.push(err("frontmatter-yaml", `YAML 解析失败：${(e as Error).message.split("\n")[0]}`, file));
    return { issues };
  }
  if (!isObj(data)) {
    issues.push(err("frontmatter-yaml", "开头的 YAML 不是一个对象", file));
    return { issues };
  }
  const id = scalar(data.id) ?? "";
  const bad = (field: string, expect: string) =>
    issues.push(err("field-type", `字段 \`${field}\` 应该是${expect}`, file, id || undefined));

  const str = (field: string): string | undefined => {
    const v = data[field as keyof typeof data];
    if (v === undefined || v === null) return undefined;
    const s = scalar(v);
    if (s === undefined) bad(field, "一个字符串");
    return s;
  };

  str("id");
  const kind = str("kind") ?? "";
  const summary = str("summary") ?? "";
  const name = str("name");
  const parent = str("parent");
  const status = str("status");

  let order: number | undefined;
  if (data.order !== undefined && data.order !== null) {
    if (typeof data.order === "number") order = data.order;
    else bad("order", "一个数字");
  }
  let tags: string[] = [];
  if (data.tags !== undefined && data.tags !== null) {
    if (Array.isArray(data.tags)) tags = data.tags.map((t) => scalar(t) ?? String(t));
    else bad("tags", "一个字符串列表");
  }

  const links: Link[] = [];
  if (data.links !== undefined && data.links !== null) {
    if (!Array.isArray(data.links)) bad("links", "一个列表");
    else
      data.links.forEach((l, i) => {
        if (!isObj(l)) {
          issues.push(err("field-type", `links 第 ${i + 1} 项不是一个对象`, file, id));
          return;
        }
        const extra: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(l)) if (!KNOWN_LINK_FIELDS.has(k)) extra[k] = v;
        links.push({
          key: `${id}#${i}`,
          from: id,
          to: scalar(l.to) ?? "",
          type: scalar(l.type) ?? "",
          label: scalar(l.label),
          value: scalar(l.value),
          // card 写成 1 时 YAML 会解析成数字，统一转成字符串再校验
          card: l.card === undefined || l.card === null ? undefined : (scalar(l.card) ?? JSON.stringify(l.card)),
          status: scalar(l.status),
          note: scalar(l.note),
          extra,
        });
      });
  }

  let matrix: MatrixDef | undefined;
  if (data.matrix !== undefined && data.matrix !== null) {
    if (isObj(data.matrix))
      matrix = {
        rows: scalar(data.matrix.rows) ?? "",
        cols: scalar(data.matrix.cols) ?? "",
        link_type: scalar(data.matrix.link_type) ?? "",
        ...(scalar(data.matrix.blank) !== undefined ? { blank: scalar(data.matrix.blank) } : {}),
      };
    else bad("matrix", "{ rows, cols, link_type, blank? }");
  }

  return {
    part: {
      id,
      name,
      kind,
      parent,
      summary,
      status,
      order,
      tags,
      links,
      matrix,
      fields: data,
      body: fm.body,
      sections: parseSections(fm.body),
      mentions: parseMentions(fm.body),
      file,
      hash: sha256(text),
    },
    issues,
  };
}

// ---------- 整个项目 ----------

/**
 * 从内存里的文件解析项目（测试用，也是 loadProject 的核心）。
 * `files` 的键是相对项目根的路径，用 `/` 分隔。
 */
export function parseProject(root: string, files: Record<string, string>): Project {
  const parseIssues: Issue[] = [];
  const configFile = CONFIG_FILES.find((f) => files[f] !== undefined) ?? CONFIG_FILE;
  const configText = files[configFile];
  if (files[CONFIG_FILE] !== undefined && files[LEGACY_CONFIG_FILE] !== undefined)
    parseIssues.push(warn("config-legacy-name", `同时有 ${CONFIG_FILE} 和旧的 ${LEGACY_CONFIG_FILE}：只读 ${CONFIG_FILE}，请删掉 ${LEGACY_CONFIG_FILE}`, LEGACY_CONFIG_FILE));
  else if (configFile === LEGACY_CONFIG_FILE)
    parseIssues.push(warn("config-legacy-name", `配置文件还叫旧名字 ${LEGACY_CONFIG_FILE}：请改名为 ${CONFIG_FILE}（旧名字暂时仍然能读）`, LEGACY_CONFIG_FILE));
  let config: ProjectConfig;
  if (configText === undefined) {
    parseIssues.push(err("config-missing", `缺少 ${CONFIG_FILE}`, CONFIG_FILE));
    config = parseConfig("{}").config;
  } else {
    const r = parseConfig(configText, configFile);
    config = r.config;
    parseIssues.push(...r.issues);
  }
  const partFiles = Object.keys(files)
    .filter((f) => f.startsWith(`${PARTS_DIR}/`) && f.endsWith(".md"))
    .sort();
  if (!Object.keys(files).some((f) => f.startsWith(`${PARTS_DIR}/`)) && configText !== undefined)
    parseIssues.push(err("parts-missing", `缺少 ${PARTS_DIR}/ 文件夹`, PARTS_DIR));

  const allParts: Part[] = [];
  const parts = new Map<string, Part>();
  for (const f of partFiles) {
    const r = parsePartFile(f, files[f]);
    parseIssues.push(...r.issues);
    if (!r.part) continue;
    allParts.push(r.part);
    if (r.part.id && !parts.has(r.part.id)) parts.set(r.part.id, r.part);
  }
  return { root, config, parts, allParts, parseIssues, configHash: configText ? sha256(configText) : "", configFile };
}

/** 读取磁盘上的项目文件夹 */
export async function loadProject(root: string): Promise<Project> {
  const abs = path.resolve(root);
  const files: Record<string, string> = {};
  for (const f of CONFIG_FILES) {
    try {
      files[f] = await readFile(path.join(abs, f), "utf8");
    } catch {
      /* 缺少配置，由 parseProject 报错 */
    }
  }
  const partsDir = path.join(abs, PARTS_DIR);
  const exists = await stat(partsDir).then((s) => s.isDirectory()).catch(() => false);
  if (exists) {
    const entries = await readdir(partsDir, { recursive: true, withFileTypes: true });
    files[`${PARTS_DIR}/`] = ""; // 标记文件夹存在
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith(".md")) continue;
      const full = path.join(e.parentPath, e.name);
      const rel = path.relative(abs, full).split(path.sep).join("/");
      if (rel.split("/").some((seg) => seg.startsWith("."))) continue;
      files[rel] = await readFile(full, "utf8");
    }
  }
  return parseProject(abs, files);
}

export function err(code: string, message: string, file?: string, part?: string): Issue {
  return { severity: "error", code, message, file, part };
}
export function warn(code: string, message: string, file?: string, part?: string): Issue {
  return { severity: "warning", code, message, file, part };
}
