// 生成一个大项目做性能测试：A 个分区 × E 个实体，每个实体 V 个取值，随机连接
// 用法：pnpm exec tsx scripts/gen-large.ts <输出文件夹> [分区=10] [实体=10] [取值=10] [每个部件的连接=2]
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const [out, A = "10", E = "10", V = "10", L = "2"] = process.argv.slice(2);
if (!out) throw new Error("usage: gen-large.ts <dir> [areas] [entities] [values] [links]");
const [na, ne, nv, nl] = [A, E, V, L].map(Number);

// 固定种子的伪随机数，保证每次生成一样
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

const root = path.resolve(out);
await rm(root, { recursive: true, force: true });
await mkdir(path.join(root, "parts"), { recursive: true });
await writeFile(
  path.join(root, "axono.yaml"),
  `spec: "0.3"
name: 性能测试（${na}×${ne}×${nv}）
statuses:
  - { id: v1, label: 第一版 }
  - { id: later, label: 以后 }
kinds:
  - { id: area, label: 分区, allowed_parents: [root] }
  - { id: entity, label: 实体, allowed_parents: [area] }
  - { id: value, label: 取值, allowed_parents: [entity] }
link_types:
  - { id: relates, label: 关联, inverse: 被关联 }
  - { id: uses, label: 使用, inverse: 被使用 }
`,
);
const parts: { id: string; kind: string; parent?: string }[] = [];
for (let a = 0; a < na; a++) {
  const area = `分区${a + 1}`;
  parts.push({ id: area, kind: "area" });
  for (let e = 0; e < ne; e++) {
    const ent = `实体${a + 1}-${e + 1}`;
    parts.push({ id: ent, kind: "entity", parent: area });
    for (let v = 0; v < nv; v++) parts.push({ id: `取值${a + 1}-${e + 1}-${v + 1}`, kind: "value", parent: ent });
  }
}
const ids = parts.filter((p) => p.kind !== "area").map((p) => p.id);
let links = 0;
for (const p of parts) {
  const ls: string[] = [];
  if (p.kind !== "area")
    for (let i = 0; i < nl; i++) {
      const to = pick(ids);
      if (to === p.id) continue;
      ls.push(`  - { to: ${to}, type: ${rand() < 0.7 ? "relates" : "uses"}, label: 动词${i + 1}${rand() < 0.15 ? ", status: later" : ""} }`);
      links++;
    }
  const body = p.kind === "entity" ? `\n## 说明\n\n${p.id} 的说明。\n\n| 字段 | 说明 |\n| --- | --- |\n| 名称 | 文本 |\n` : "";
  await writeFile(
    path.join(root, "parts", `${p.id}.md`),
    `---\nid: ${p.id}\nkind: ${p.kind}\n${p.parent ? `parent: ${p.parent}\n` : ""}summary: ${p.id} 的一句话摘要\nstatus: v1\n${ls.length ? `links:\n${ls.join("\n")}\n` : ""}---\n${body}`,
  );
}
console.log(`wrote ${parts.length} parts, ${links} links to ${root}`);
