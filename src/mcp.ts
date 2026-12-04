// MCP 服务器（stdio）：把 ops.ts 的读写操作暴露给 AI。工具名和参数按规范 §12；约定按 §11 写进 instructions
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { GENERATOR } from "./build.js";
import { OpError, Workspace, check, createPart, getPart, getView, impact, overview, search, updatePart } from "./ops.js";

export const INSTRUCTIONS = `Axono：一个部件一个 markdown 文件的部件拆解图。按层级读，省 token：
1. 先 overview（顶层部件一行一个、顶层之间的汇总连接）。
2. 只对相关部件 get_part lod 1（字段、子部件、进出连接、正文各节的标题和字数，附 base_hash）。
3. 只在需要细节时 get_part lod 2，最好只取一节（section）。
4. 想知道"改了 X 会影响谁"用 impact，不要全文搜索后逐个打开；矩阵推出的隐含连接也算在内。
5. 写入用 create_part / update_part；update 必须带读取时拿到的 base_hash，不符会被拒绝并返回最新内容。
6. 写入只拒绝本次新引入的错误；项目里原有的错误只提示。新建或修改后逐条回答返回的 checklist，matrix_hints 里的格子要补。
7. 列表超过 50 项会分页：用返回的 next_cursor 继续。
8. 不要改 .axono/（生成物）。删除、移动、改名工具还没有。`;

const json = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v) }] });
const fail = (e: unknown) => ({ content: [{ type: "text" as const, text: e instanceof OpError ? e.message : `内部错误：${String(e)}` }], isError: true });
const wrap =
  <A>(fn: (a: A) => Promise<unknown>) =>
  async (a: A) => {
    try {
      return json(await fn(a));
    } catch (e) {
      return fail(e);
    }
  };

const READ = { readOnlyHint: true, openWorldHint: false };
const cursor = z.string().optional().describe("分页：上一次返回的 next_cursor");
const link = z.object({ to: z.string(), type: z.string() }).catchall(z.unknown()).describe("连接：{ to, type, label?, value?, card?, status?, note? }");

export function createMcpServer(projectDir: string): McpServer {
  const ws = new Workspace(projectDir);
  const server = new McpServer({ name: "axono", version: GENERATOR.version }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "overview",
    { title: "总览", description: "第一步：项目名、部件和连接数、错误数、类型表、顶层部件（一行一个）和顶层之间的汇总连接。", inputSchema: {}, annotations: READ },
    wrap(async () => overview(ws)),
  );

  server.registerTool(
    "get_part",
    {
      title: "读部件",
      description: "lod 1（默认）：字段、子部件、进出连接、自身关系、正文各节的标题和字数，附 base_hash。lod 2：正文全文，或用 section 只取一节。先 lod 1，需要细节再 lod 2。",
      inputSchema: { id: z.string(), lod: z.union([z.literal(1), z.literal(2)]).optional(), section: z.string().optional().describe("lod 2 时只取这一节（## 标题文字）") },
      annotations: READ,
    },
    wrap(async (a: { id: string; lod?: 1 | 2; section?: string }) => getPart(ws, a.id, a.lod ?? 1, a.section)),
  );

  server.registerTool(
    "get_view",
    {
      title: "读视图",
      description: "一个部件内部的结构：子部件（一行一个）、子部件之间的连线（含子孙的汇总）、外部部件和上级、矩阵（规则部件）。不写 id 是根视图。",
      inputSchema: { id: z.string().optional() },
      annotations: READ,
    },
    wrap(async (a: { id?: string }) => getView(ws, a.id)),
  );

  server.registerTool(
    "impact",
    {
      title: "影响范围",
      description: "改了某个部件会影响谁：沿连接走 depth 步（默认 2），矩阵推出的隐含连接也算；可选把父子关系、[[提及]] 算进去。返回到达的部件、距离和路径，以及相关的规则矩阵。",
      inputSchema: {
        id: z.string(),
        depth: z.number().int().min(1).max(6).optional(),
        direction: z.enum(["out", "in", "both"]).optional(),
        include_parent: z.boolean().optional(),
        include_mentions: z.boolean().optional(),
        cursor,
      },
      annotations: READ,
    },
    wrap(async (a: Parameters<typeof impact>[1]) => impact(ws, a)),
  );

  server.registerTool(
    "search",
    {
      title: "搜索",
      description: "按 id、名称、摘要和正文搜索，可按 kind、status、tag 过滤。返回部件一行化和命中片段。",
      inputSchema: { query: z.string().optional(), kind: z.string().optional(), status: z.string().optional(), tag: z.string().optional(), cursor },
      annotations: READ,
    },
    wrap(async (a: Parameters<typeof search>[1]) => search(ws, a)),
  );

  server.registerTool(
    "check",
    { title: "校验", description: "校验整个项目（规范 §8），返回错误和警告，一行一条。", inputSchema: { cursor }, annotations: READ },
    wrap(async (a: { cursor?: string }) => check(ws, a.cursor)),
  );

  server.registerTool(
    "create_part",
    {
      title: "新建部件",
      description:
        "新建一个部件文件（放在父部件文件所在的文件夹）。写前写后各校验一次，会引入新错误时撤销。返回新部件、base_hash、展开后的 checklist（逐条回答）和 matrix_hints（规则矩阵里要补的格子）。",
      inputSchema: {
        id: z.string(),
        kind: z.string(),
        summary: z.string().describe("一句话，回答它是什么；不写数字和理由"),
        parent: z.string().optional(),
        name: z.string().optional(),
        status: z.string().optional(),
        order: z.number().optional(),
        tags: z.array(z.string()).optional(),
        links: z.array(link).optional(),
        matrix: z.object({ rows: z.string(), cols: z.string(), link_type: z.string(), blank: z.string().optional() }).optional(),
        fields: z.record(z.string(), z.unknown()).optional().describe("其他字段，原样写入"),
        body: z.string().optional().describe("正文 markdown，用 ## 分节"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    wrap(async (a: Parameters<typeof createPart>[1]) => createPart(ws, a)),
  );

  server.registerTool(
    "update_part",
    {
      title: "修改部件",
      description:
        "修改一个部件：必须带读取时拿到的 base_hash（不符就拒绝并返回最新内容）。fields 改字段（值为 null 删除该字段；links 是整体替换）；section 只替换一节正文（没有就追加）；body 替换整篇正文。会引入新错误时恢复原文件。",
      inputSchema: {
        id: z.string(),
        base_hash: z.string(),
        fields: z.record(z.string(), z.unknown()).optional(),
        section: z.object({ heading: z.string(), text: z.string() }).optional(),
        body: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    wrap(async (a: Parameters<typeof updatePart>[1]) => updatePart(ws, a)),
  );

  return server;
}

export async function runMcp(projectDir: string): Promise<void> {
  const server = createMcpServer(projectDir);
  await server.connect(new StdioServerTransport());
}
