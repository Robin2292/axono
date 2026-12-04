# Third-party notices

Axono itself is MIT-licensed (see `LICENSE`). It depends on, and the
published package contains, code from the projects below.

## Installed as dependencies (command line, MCP server, layout engine)

| Package | License | Source |
| --- | --- | --- |
| @modelcontextprotocol/sdk | MIT | https://github.com/modelcontextprotocol/typescript-sdk |
| elkjs | EPL-2.0 (dual-licensed EPL-2.0 OR GPL-3.0-or-later; Axono uses it under EPL-2.0) | https://github.com/kieler/elkjs |
| yaml | ISC | https://github.com/eemeli/yaml |
| zod | MIT | https://github.com/colinhacks/zod |

Their own transitive dependencies are MIT, ISC, BSD-2-Clause or BSD-3-Clause
(checked with `pnpm licenses list --prod`).

## Bundled into the viewer (`dist/viewer/`)

The browser viewer is a pre-built bundle. It contains:

| Package | License | Source |
| --- | --- | --- |
| React, React DOM | MIT | https://github.com/facebook/react |
| React Flow (`@xyflow/react`, `@xyflow/system`) | MIT | https://github.com/xyflow/xyflow |
| zustand, classcat (used by React Flow) | MIT | https://github.com/pmndrs/zustand, https://github.com/lukeed/classcat |
| d3-force, d3-quadtree, d3-dispatch, d3-timer, d3-zoom, d3-drag, d3-selection, d3-transition, d3-interpolate, d3-color | ISC | https://github.com/d3 |
| d3-ease | BSD-3-Clause | https://github.com/d3/d3-ease |
| elkjs (in the layout worker, `layout.worker-*.js`) | EPL-2.0 | https://github.com/kieler/elkjs |

**React Flow attribution.** The viewer keeps React Flow's "React Flow"
attribution link visible in the bottom-left corner of the canvas.

**elkjs (EPL-2.0).** elkjs is used unmodified. Its source code is available
from the repository above; the EPL-2.0 text is at
https://www.eclipse.org/legal/epl-2.0/. The EPL-2.0 terms apply to elkjs only,
not to the rest of Axono.
