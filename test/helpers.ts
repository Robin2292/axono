import { stringify } from "yaml";
import { checkProject } from "../src/check.js";
import { Model } from "../src/model.js";
import { parseProject } from "../src/parse.js";

export const BASE_CONFIG = `
spec: "0.2"
name: 测试
statuses:
  - { id: v1, label: 第一版 }
  - { id: later, label: 以后 }
kinds:
  - { id: area, label: 分区, allowed_parents: [root] }
  - id: entity
    label: 实体
    allowed_parents: [area]
    required_fields: [status]
    required_sections: [字段]
  - { id: enum, label: 取值集合 }
  - { id: value, label: 取值, allowed_parents: [enum] }
  - { id: rule, label: 规则 }
  - { id: thing, label: 东西 }
link_types:
  - { id: relates, label: 关联, inverse: 被关联 }
  - { id: contains, label: 包含, inverse: 属于 }
  - { id: prefers, label: 偏好, inverse: 被偏好, values: [偏好, 可, 排斥] }
  - { id: dimension, label: 维度, inverse: 作为维度用于 }
`;

export type PartSpec = Record<string, unknown> & { id: string; body?: string };

/** 生成一个部件文件的内容 */
export function partFile(spec: PartSpec): string {
  const { body, ...fm } = spec;
  return `---\n${stringify(fm)}---\n${body ?? ""}`;
}

/** 用部件列表在内存里建一个项目；默认 kind = thing、summary = id */
export function makeProject(parts: PartSpec[], config = BASE_CONFIG, extraFiles: Record<string, string> = {}) {
  const files: Record<string, string> = { "axono.yaml": config, ...extraFiles };
  for (const p of parts) files[`parts/${p.id}.md`] = partFile({ kind: "thing", summary: p.id, ...p });
  return parseProject("/virtual", files);
}

export function makeModel(parts: PartSpec[], config?: string) {
  return new Model(makeProject(parts, config));
}

export function codes(parts: PartSpec[], config?: string, extraFiles?: Record<string, string>) {
  const r = checkProject(makeProject(parts, config, extraFiles));
  return { errors: r.errors.map((i) => i.code), warnings: r.warnings.map((i) => i.code), raw: r };
}
