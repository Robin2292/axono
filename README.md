# Axono

**Drill-down parts diagrams for any complex system — one markdown file per part, readable and editable by people and AI.**

The name comes from *axonometric* projection, the drawing style of industrial exploded views.

Axono turns a folder of markdown files into a layered diagram. Each file is one part: its parent, its typed links to other parts, and free-form notes. You open the top level in a local web viewer and click your way down, layer by layer. AI assistants read and edit the same files through an MCP server, one level at a time, with checklists and validation on every write.

![The car example in the Axono viewer](viewer/screenshots/car-1-root.png)

## Install

Needs Node.js 22 or newer. No global install is required:

```bash
npx @robin_z/axono view .        # start the viewer for the project in this folder and open the browser
```

The package is published under the npm scope `@robin_z`; the command it provides is `axono`. To type `axono` directly, install it globally: `pnpm add -g @robin_z/axono` (or `npm i -g @robin_z/axono`), then `axono view .`.

## Viewer

```bash
npx @robin_z/axono view <project>              # http://localhost:4173/, rebuilds and refreshes when files change
npx @robin_z/axono view <project> --no-open    # don't open the browser
npx @robin_z/axono check <project>             # validate; exit code 1 on errors
npx @robin_z/axono build <project>             # write .axono/, including a static viewer you can open by double-clicking
```

- **Structure view**: one part at a time, laid out automatically (ELK). Click a card for details, double-click to drill in. Parts outside the current view sit beside it under "相关的其他分区", each joined by one faint summary line labelled ×N; hover or select a card to draw its individual links instead.
- **Lines**: one line per pair of parts, whichever way the links go (arrows at both ends when they go both ways). Only links directly between the two cards are written on the line; links rolled up from deeper parts show as a thicker line with no text. Click a line to see every link behind it, grouped by direction and by link text.
- **Preview**: hover a card's child count or › to see its full sub-view (the real cards and lines; scroll to pan, pinch to zoom, double-click a card inside to go there), with an Open button; click › to drill in directly (works on touch too). With the keyboard, Space toggles the preview of the focused card.
- **Switching views**: click the Axono logo for a searchable list of every view (↑↓, Enter, Esc). "全部视图" shows every view as a card with a thumbnail.
- **Fixing things you spot**: a card's popover has "在编辑器中打开" (opens its `.md` file; set `AXONO_EDITOR=code` or similar to choose the editor) and "复制引用" (copies `[[id]]` to paste to an AI assistant). Editing itself happens in the markdown files or through the MCP server.
- **Graph view** (`G`): every link in the current subtree, force-directed.
- **Keyboard**: arrow keys move between cards, Enter opens and enters, Esc closes, Backspace goes up.
- Everything runs on your machine; nothing is uploaded.

**macOS app (optional).** From a source checkout, `pnpm macos:app` builds `Axono.app` into `/Applications`: double-click it, pick a project (recent ones are remembered, or drop a folder on the icon), and the viewer opens in your browser. Quitting the app stops the servers it started. It uses the global `axono` command if there is one, otherwise `npx -y @robin_z/axono`. The app is ad-hoc signed for your own machine only.

## MCP (for AI assistants)

`npx @robin_z/axono mcp <project>` serves MCP tools over stdio: `overview`, `get_part`, `get_view`, `impact`, `search`, `check`, `create_part`, `update_part`. Writes are validated before and after, are atomic, and require the `base_hash` from the last read.

**Claude Code** — add `.mcp.json` to the root of your project:

```json
{
  "mcpServers": {
    "axono": { "command": "npx", "args": ["-y", "@robin_z/axono", "mcp", "."] }
  }
}
```

**Claude desktop** — Settings → Developer → Edit Config, add the same entry under `mcpServers` with the absolute path of your project instead of `"."`, then restart Claude. If Claude can't find `npx` (for example with nvm), use its absolute path (`which npx`).

## File format

A project is a folder with `axono.yaml` (part kinds, link types, checklists) and `parts/**/*.md`. See [docs/格式规范.md](docs/格式规范.md) (Chinese) and the examples in [`examples/`](examples/).

Projects created before the rename still work: if there is no `axono.yaml`, Axono reads `partscope.yaml` and `check` reports a warning asking you to rename it. The `PARTSCOPE_PROJECT` environment variable is still read when `AXONO_PROJECT` is not set.

## License

MIT — see [LICENSE](LICENSE). Third-party licenses (React, React Flow, d3, elkjs under EPL-2.0, …) are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

# 中文说明

## Axono

把任何复杂系统拆成可以层层点开的部件图，人和 AI 都能读、能改。

**状态（2026-12-04）**：核心引擎、自动布局、风格样张（选定 B）、正式查看器、给 AI 用的 MCP 服务器第一版都已完成。

用法（不需要全局安装，Node.js 22 以上）：

```bash
npx @robin_z/axono view <项目>               # 打开 http://localhost:4173/ 并自动打开浏览器，改文件自动刷新；--no-open 不打开浏览器
npx @robin_z/axono check <项目>              # 校验，有错误时退出码为 1
npx @robin_z/axono build <项目>              # 生成 .axono/：index.json、index.md、views/、parts/，以及静态查看器 viewer/index.html（双击即可打开）
npx @robin_z/axono show 精灵物种 -C <项目> --lod 1
```

npm 包名是 `@robin_z/axono`（`axono` 被 npm 判定和已有的 `hono` 太像，不能用），装好后的命令叫 `axono`。想直接敲 `axono`，就全局安装：`pnpm add -g @robin_z/axono`，之后 `axono view .`。

开发（在源码仓库里）：

```bash
nvm use && pnpm install
pnpm build                                     # 核心库 + 查看器
pnpm axono view examples/nova-sample       # 从源码运行（tsx）
pnpm test
pnpm test:e2e                                  # Playwright 端到端测试（用本机 Chrome）
pnpm screenshots                               # 查看器截图 → viewer/screenshots/
```

开发查看器：`pnpm viewer:dev`（默认打开 `examples/nova-sample`；`AXONO_PROJECT=examples/car pnpm viewer:dev` 换项目）。

### 查看器

- **结构图**：一个部件的视图（子部件、外部、上级、汇总连线），坐标来自引擎的 ELK 布局。触控板双指平移、捏合缩放，右下角放大、缩小、适配全图。单击看浮窗，双击进入子部件：镜头推近被点的卡片，再展开成下一屏的图框；返回时反过来。
- **关系网**：当前部件整个子树的具体连接（不汇总），力导向布局在 Web Worker 里算。按 `G` 在两种视图间切换。
- **键盘**：方向键在卡片间移动，Enter 打开浮窗，再按 Enter 进入，Esc 关浮窗，Backspace 回上一层。
- **外部分区和汇总线**：子视图里，外部卡片排在图框旁边，上方有小标题"相关的其他分区"；每张外部卡片始终有一条从图框边框连过去的汇总线，标"×条数"，比内部连线淡。具体的外部连线默认不画：悬停图框里的卡片（或悬停汇总线）时画出相关的具体连线，对应的汇总线淡下去；点选（打开浮窗）后一直画着。外部连线不参与排版，用绕开卡片的正交路径。根视图仍然画顶层之间的汇总线。
- **悬停预览**：有子部件的卡片，悬停"子部件数"或右下角的"›"约 0.3 秒，弹出完整的子视图（真实的卡片、连线和文字，可以平移缩放，双击里面的卡片直接进入；不盖住卡片，放不下时换到空间最大的一边并等比缩小），右上角"打开"直接进入；移进预览时保持打开。点"›"直接进入（触屏也一样）。外部卡片右下角有同样的入口。键盘聚焦卡片时按 Space 显示或隐藏预览，Enter 照旧。
- **连线**：一对部件只画一条线，不分方向（两个方向都有时两头都有箭头）。线上只写两端正好是这两张卡片的直接连接（"驻守""拥有"）；来自子孙的汇总连接不写字，线越粗表示条数越多。点线看明细：按方向、再按连接文字分组，超过 8 条的组先收起。直接连接的文字只显示最多的一两项，其余收进"+N"；标签不会压住任何卡片（含图框标题）。
- **切换视图**：点左上角的 Axono 弹出切换面板：搜索框、"全部视图"、按层级缩进的所有视图，当前视图高亮；↑↓ 选择，Enter 打开，Esc 关闭。"全部视图"页每张图一张卡片（缩略图、名字、所在位置、摘要），可以搜索。
- **看到问题马上去改**：卡片浮窗里有「在编辑器中打开」（打开这个部件的 `.md`；默认用系统程序，设 `AXONO_EDITOR=code` 之类可以指定编辑器）和「复制引用」（复制 `[[id]]`，粘贴给 AI）。修改本身在 markdown 文件里做，或者交给 AI 通过 MCP 写。
- **只有一个顶层部件**（如汽车）时，根视图直接显示它的子视图。
- **实测布局**：卡片和标签按真实字体量宽度，在 Worker 里重跑 ELK；每条线两端各一个端口，多条线汇入同一方框时分开。
- **按需加载**：先读 `index.json`（全部部件的 L0 和连接）；进入视图时读 `views/<id>.json`，打开浮窗时读 `parts/<id>.json`；悬停时预取。`view` 只预先写索引和部件文件，视图第一次被请求时才算布局，空闲时在后台预热。
- **性能**（1110 个部件、2200 条连接，`scripts/gen-large.ts` 生成）：`view` 0.9 秒就绪；最慢的视图第一次打开约 0.7 秒（含端口分配），之后 1 毫秒内；1110 个节点、3299 条线的关系网约 1.7 秒出图，悬停 60–75 毫秒，平移每帧约 40 毫秒。

### macOS 应用（可选）

在源码仓库里运行 `pnpm macos:app`，会生成 `Axono.app` 并装进"应用程序"文件夹：双击打开，选一个项目（记住最近 8 个；也可以把文件夹拖到图标上），浏览器里就打开查看器。应用开着时服务一直在，从程序坞退出 Axono 会停止它启动的全部服务；再点程序坞图标可以打开另一个项目，端口自动避开已占用的。优先用全局命令 `axono`，没有就用 `npx -y @robin_z/axono`。只做本机临时签名，不分发。源码在 `scripts/macos/`，日志在 `~/Library/Logs/Axono/`。

### 给 AI 用：MCP 服务器

`npx @robin_z/axono mcp <项目>` 通过 stdio 提供 MCP 工具（不写路径时用环境变量 `AXONO_PROJECT`，再没有就用当前文件夹）。

| 工具 | 作用 |
| --- | --- |
| `overview` | 第一步：顶层部件（一行一个）、顶层之间的汇总连接、类型表、错误数 |
| `get_part` | lod 1：字段、子部件、进出连接、自身关系、正文各节标题，附 `base_hash`；lod 2：正文，可以只取一节 |
| `get_view` | 一个部件内部的结构，含汇总连线和矩阵 |
| `impact` | 改了某个部件会影响谁（含矩阵推出的隐含连接；可选父子关系和提及） |
| `search` | 按文字搜索，可按类型、状态、标签过滤 |
| `check` | 校验 |
| `create_part` | 新建部件；返回展开后的清单和矩阵要补的格子 |
| `update_part` | 修改字段或某一节正文；必须带 `base_hash`，不符就拒绝并返回最新内容 |

写入前后各校验一次，只拒绝本次新引入的错误，用临时文件加改名原子写入。列表超过 50 项分页。`axono view` 开着时，MCP 写入后查看器会自动刷新。删除、移动、改名工具还没有。

**Claude Code**：在要用的项目根目录放一个 `.mcp.json`（项目级配置，只影响这个项目）：

```json
{
  "mcpServers": {
    "axono": {
      "command": "npx",
      "args": ["-y", "@robin_z/axono", "mcp", "."]
    }
  }
}
```

`"."` 表示 Claude Code 启动时所在的项目文件夹；也可以写成部件项目的绝对路径。Claude Code 第一次读到这个文件时会问你是否启用。

**Claude 桌面版**：打开 设置 → 开发者 → 编辑配置（`claude_desktop_config.json`），在 `mcpServers` 里加一项，然后重启 Claude：

```json
{
  "mcpServers": {
    "axono-myproject": {
      "command": "npx",
      "args": ["-y", "@robin_z/axono", "mcp", "/绝对路径/到/你的部件项目"]
    }
  }
}
```

桌面版不会用 nvm 切换 Node；如果找不到 `npx`，把 `command` 改成它的绝对路径（终端里 `which npx` 可以查到）。从源码仓库运行时，也可以写 `"command": "node"`、`"args": ["<仓库>/dist/cli.js", "mcp", "."]`（先 `pnpm build`）。

| 文件 | 内容 |
| --- | --- |
| [docs/定位.md](docs/定位.md) | 为什么做、给谁、同类工具对比、第一版范围、最大风险 |
| [docs/格式规范.md](docs/格式规范.md) | 项目和部件文件的格式、三层颗粒度、视图、校验、给 AI 的读写约定、MCP 工具草案 |
| [docs/决策记录.md](docs/决策记录.md) | 已经定下的决定和理由 |
| [docs/规范问题.md](docs/规范问题.md) | 实现时发现的规范歧义，待决定 |
| [docs/审查/](docs/审查/) | 独立审查报告和处理记录 |
| [docs/验证/](docs/验证/) | 对现有工具的实测验证 |
| [AGENTS.md](AGENTS.md) | 在这个仓库里工作的规范 |
| [docs/发布准备.md](docs/发布准备.md) | 包名候选、打包实测、发布前要做的事 |
| [LICENSE](LICENSE)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | MIT 许可证；依赖的许可证 |

代码：`src/`（核心库、命令行、数据服务），`viewer/`（查看器，React + React Flow），`test/`，示例项目在 `examples/`（`car`、`nova-sample`），风格样张在 `prototypes/viewer-styles/`。
