# artcraft-command-bridge

[English](README.md) · [简体中文](README.zh-CN.md)

**One MCP server for the 20 [ArtCraft Crafting Apps](https://getartcraft.com/apps) — 5 tools instead of 734.**

`artcraft-command-bridge` is an MCP server that drives the installed ArtCraft
CLIs. It is a **bridge**, not an installer or updater: install and update the
apps with the ArtCraft Launcher (or their standalone installers), then let this
server expose them to your agent through five tools.

Each Crafting App ships its own MCP server. Some expose one tool per engine
command; others now ship small meta-tool sets (AniCraft 5 tools, LightCraft 16,
SolidCraft 9). Across all 20 apps the default MCP servers still register
**734 tools / 669.2 KB of schema ≈ 171k tokens** of permanently resident
context, re-sent on *every* request. This bridge keeps the same engines behind
a directory and a dispatcher:

```text
734 tools · 669.2 KB · ~171,000 tokens   →   5 tools · 4.8 KB · ~1,200 tokens
```

Schema measured on 2026-12-24 with the 19 registry-backed apps installed on
Windows plus StencilCraft 0.1.1 from its portable build. The 19 registry apps
expose **11,460 command IDs**.

---

## Why this exists

MCP clients register a server's tool list in full. The protocol has no
"just give me the names, fetch the schema on demand" mode — the client calls
`tools/list` once and keeps every tool's `name` + `description` + `inputSchema`
in the system payload forever. Some clients have an on-demand tool *search*
facility, but that covers deferred tools (cron, integrations), not MCP server
tools.

The Crafting Apps already share one model that is perfect for this:

- `commands` — lists stable command IDs with their parameters
- `run` / `batch` — executes those IDs

Measured across the 19 registry-backed apps on 2026-12-24, that is **11,460
command IDs**. StencilCraft has no `commands` listing — it takes documented
engine commands through repeatable `--command` JSON flags — and the native MCP
tool lists are only a subset view of the same engines. So the tools do not need
to be flattened into 734 separate entries — they need to be a **directory** and
a **dispatcher**, which is what this is.

A few native MCP servers have started to slim down: AniCraft defaults to 5
meta-tools (`anicraft_commands`, `anicraft_run`, `anicraft_run_script`,
`anicraft_document`, `anicraft_render`), LightCraft to 16, SolidCraft to 9.
PdfCraft still defaults to 217 granular tools, with an opt-in
`pdfcraft-cli mcp --compact` (17 tools). Those modes are per-app and have no
common naming, discovery or execution shape, and the default totals above
still hold for the suite. The bridge gives every app the same five tools and a
single way to discover and run work.

## Quick start

### 1. Install the apps

Install the apps you need — see [getartcraft.com/apps](https://getartcraft.com/apps).
The recommended path is the ArtCraft Launcher, which installs every app and keeps
them updated. Each app installs a `<app>-cli` binary.

The bridge does not install or update them. Updating an app only invalidates its
registry cache; it does not change the bridge code.

### 2. Register the server

OpenCode (`~/.config/opencode/opencode.json`):

```jsonc
{
  "mcp": {
    "servers": {
      "artcraft-command-bridge": {
        "type": "local",
        "command": ["node", "D:/path/to/artcraft-command-bridge/server.js"],
        "enabled": true
      }
    }
  }
}
```

Other MCP clients (`mcpServers`):

```jsonc
{
  "mcpServers": {
    "artcraft-command-bridge": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/artcraft-command-bridge/server.js"]
    }
  }
}
```

Or install the package globally:

```sh
npm install -g artcraft-command-bridge
```

The npm package includes `skills/artcraft/SKILL.md`; copy or link that directory
to the skill location used by your MCP client when the client does not discover
package skills automatically.

### 3. Restart and verify

Restart the client so the tools load. Then call `artcraft_apps`: it lists all
20 app entries and `installed_count` reports how many are present on this
machine.

## The 5 tools

| Tool | What it does |
|---|---|
| `artcraft_apps` | Compact installed/missing list by default; `detail:"full"` adds versions, paths and purposes. |
| `artcraft_commands` | List command IDs or describe exact IDs. List mode returns IDs only; parameter strings are capped. Cached locally. |
| `artcraft_run` | Execute commands in order. Compact results, truncated output, base64 redaction, optional preview. |
| `artcraft_cli` | Escape hatch — run any CLI subcommand verbatim, with output truncation and image preview. |
| `artcraft_help` | An app's own `--help` text. |

## Token efficiency

The default path is optimized for context:

- `artcraft_commands` starts in **list mode** (default `limit:10`, IDs only).
  A filter with at most 3 matches returns `params`; broader matches stay
  compact. Pass `ids:[...]` (max 6) for commands you will run. Parameter strings
  are capped at 2,400 chars by default.
- `artcraft_run` omits raw `stdout` when parsed `results` exist. Set
  `include_stdout:true` to keep it. Raw output is capped at 6,000 chars and
  structured results at 8,000 chars; full streams/results go to temp files.
- Long base64/image strings are replaced with a compact `omitted` descriptor.
- Image previews are **off by default**. Set `preview:"auto"` or `"image"` for
  visual verification; at most one image is attached. Images over 1,024px or
  4MB are rejected with a warning so a smaller preview can be exported.
- MCP text content is compact JSON. The duplicate `structuredContent` payload
  is off by default; set `ARTCRAFT_STRUCTURED=1` only when a client requires it.

## The 20 apps

| App | Pick it for | `run` style | Registry |
|---|---|---|---|
| **PhotoCraft** (`photocraft`) | Pixel editing, layers, masks, PSD | `cmd-params` | `commands --json` |
| **LightCraft** (`lightcraft`) | RAW development, culling, variants | `positional` | `commands --json` |
| **VectorCraft** (`vectorcraft`) | Logos, icons, paths, print vector | `cmd-params` | `commands --json` |
| **AniCraft** (`anicraft`) | 2D vector animation, tweens, timelines, GIF | `script-json-cmd` | `commands` (JSON) |
| **FigCraft** (`figcraft`) | UI screens, components, prototypes | `script-json` | `commands --json` |
| **DesignCraft** (`designcraft`) | Multi-page print, master pages, PDF/X | `cmd-inline-eq` | `commands` (JSON) |
| **GridCraft** (`gridcraft`) | Spreadsheets, formulas, charts | `cmd-inline-eq` | `commands --json` |
| **SoundCraft** (`soundcraft`) | Audio editing, podcast, mix/master | `cmd-inline-eq` | `commands` (text table) |
| **DeckCraft** (`deckcraft`) | Slide decks, pptx | `cmd-inline-eq` | `commands` (text table) |
| **WordCraft** (`wordcraft`) | Long-form documents, docx | `cmd-inline-eq` | `commands --json` |
| **CADCraft** (`cadcraft`) | 2D CAD drafting, dimensions, DXF/DWG | `cmd-inline-sp` | `commands` (JSON) |
| **SolidCraft** (`solidcraft`) | 3D solids, STEP drawings, STL/OBJ export | `script-json` | `commands` (JSON) |
| **EffectCraft** (`effectcraft`) | Motion graphics, keyframes, comps | `positional` | `commands --json` |
| **FilmCraft** (`filmcraft`) | Video timeline, cuts, captions, MP4 | `script-jsonl` | `commands --json` |
| **TextureCraft** (`texturecraft`) | 3D texture sets, painting, baking | `batch-json` | `commands` (text table) |
| **MaterialCraft** (`materialcraft`) | Procedural PBR materials, node graphs | `batch-json` | `commands` (JSON) |
| **PdfCraft** (`pdfcraft`) | PDF merge/split, forms, OCR, redact | `tool-script` | `tools` |
| **StencilCraft** (`stencilcraft`) | Vinyl, stencil and laser cut prep — kerf, tiling, SVG/DXF/G-code | `command-flags` | `--help` (no `commands`) |
| **MailCraft** (`mailcraft`) | Email, contacts, calendar, mailbox files | `cmd-inline-eq` | `commands --json` |
| **Craft Anything** (`craft-anything`) | Understanding an unknown binary/app/site | `cli-only` | `commands` (JSON) |

Style reference:

```text
cmd-params      --cmd <id> --params <json>        PhotoCraft, VectorCraft
cmd-inline-eq   --cmd <id>={<json>}               DesignCraft, GridCraft, SoundCraft,
                                                   DeckCraft, WordCraft, MailCraft
cmd-inline-sp   --cmd '<id> <json>'                CADCraft
positional      <id> <json>                       LightCraft, EffectCraft
script-json     run <script.json>                 FigCraft, SolidCraft
                                                   ({command, params})
script-json-cmd run <doc> <script.json>           AniCraft ({cmd, params})
script-jsonl    run <script.jsonl>                FilmCraft ({id, params})
batch-json      batch <script.json>               TextureCraft, MaterialCraft
                                                   ({open, steps, save})
tool-script     run --script steps.json           PdfCraft ({tool, args})
command-flags   run --in <doc> --command <json>   StencilCraft ({command, params},
                ... --export <out>                repeatable)
cli-only        <tool> [args]                     Craft Anything (one subcommand
                                                   per tool, no run form)
```

Registry notes:

- `commands --json` is the preferred shape.
- CADCraft/DesignCraft treat `--json` as a filter and return `[]`; MaterialCraft
  rejects it as an unknown option. The bridge falls back to plain `commands`.
- AniCraft reads `--json` as a flag that wants a value and errors out; its plain
  `commands` already prints JSON.
- DeckCraft/SoundCraft/TextureCraft print plain-text tables.
- PdfCraft has no `commands`; the bridge normalizes its `tools` list.
- StencilCraft has no `commands` either; `artcraft_commands` returns its
  `--help` usage. Engine commands (`shape.add-rect`, `query.node-count`, …) are
  passed as repeatable `--command '{"command":"<id>","params":{...}}'` objects
  and `run` requires `--in` and `--export`. The command set is documented in
  the upstream [docs/mcp.md](https://github.com/storytold/stencilcraft/blob/main/docs/mcp.md).
- Craft Anything names the tool id `command`, the title `title` and the summary
  `summary`; the bridge maps them onto `id` / `label` / `description`.
- MailCraft writes results to stdout only with `--print`; the bridge adds it.

## Craft Anything is a different shape

Craft Anything is not a `commands` + `run` engine. It is an agent front-end
whose **every tool is its own subcommand** (`core-target-open`,
`core-session-show`, …), so there is no script to hand the bridge.

The bridge therefore treats it as `cli-only`:

- `artcraft_commands` gives the directory of its 334 tools — id, title, summary
  and toolset.
- `artcraft_cli` runs one tool verbatim, e.g.
  `{"app":"craft-anything","args":["core-session-show","--format","json"]}`.
- `artcraft_run` refuses it and points at the escape hatch.

Per-tool options are not in the registry; read them with
`artcraft_help` and `args:["core-target-open","--help"]`. Which tools are usable
depends on the installed engines and the Clean room / Deep mode — ask
`artcraft_cli` with `args:["capabilities"]`.

## Examples

```jsonc
// list matching IDs only (broad query; keeps params out of context)
{ "app": "figcraft", "filter": "node", "limit": 10 }

// get full params for the commands you will run
{ "app": "figcraft", "ids": ["node.create"] }

// build a frame
{
  "app": "figcraft",
  "steps": [
    { "id": "node.create", "params": { "type": "frame", "name": "Hero", "width": 1200, "height": 800 } }
  ],
  "output": "D:/out/hero.figcraft"
}

// export it (not a command ID — use the escape hatch); preview attaches the PNG
{
  "app": "figcraft",
  "args": ["export", "hero.figcraft", "-o", "hero.png", "--format", "png", "--node", "Hero"],
  "preview": "auto"
}

// draw on the animation stage and save the document
{
  "app": "anicraft",
  "steps": [
    { "id": "draw.rect", "params": { "x": 10, "y": 10, "w": 80, "h": 40 } }
  ],
  "output": "D:/out/scene.anicraft"
}

// paint a texture set and save the native project (batch-json style)
{
  "app": "texturecraft",
  "steps": [
    { "id": "layer.add.fill", "params": { "name": "Base", "color": "#c94f3d" } }
  ],
  "output": "D:/out/armor.tcraft"
}

// build a procedural material package (batch-json style)
{
  "app": "materialcraft",
  "steps": [
    { "id": "graph.seed", "params": { "seed": 7 } }
  ],
  "output": "D:/out/brick.sbs"
}

// model a solid and export it as a mesh
{
  "app": "solidcraft",
  "steps": [
    { "id": "sketch.create", "params": { "plane": "XY" } }
  ],
  "output": "D:/out/part.stl"
}

// prepare a stencil and export cut geometry (needs an input document first;
// create one with artcraft_cli args:["make-starter","--out","D:/out/starter.stencilcraft"])
{
  "app": "stencilcraft",
  "input": "D:/out/starter.stencilcraft",
  "steps": [
    { "id": "shape.add-rect", "params": { "x": 10, "y": 10, "width": 20, "height": 10 } },
    { "id": "query.node-count", "params": {} }
  ],
  "output": "D:/out/cut.svg"
}

// Craft Anything: one tool, one subcommand
{
  "app": "craft-anything",
  "args": ["core-session-show", "--format", "json"]
}
```

## Registry cache and updates

`artcraft_commands` does not spawn the CLI on every call. The first read of an
app pulls its registry once and writes it to a per-machine cache; later reads
are served from disk. The cache key is the CLI's **path + mtime + size**, so
updating an app invalidates its entry automatically.

```sh
artcraft-sync-registry                 # installed global CLI
node tools/sync-registry.js            # or from a checkout
node tools/sync-registry.js --check    # only fill missing/stale entries
node tools/sync-registry.js --app figcraft pdfcraft
node tools/sync-registry.js --clear    # delete the cache
```

Pass `refresh: true` to `artcraft_commands` to re-read one app. Override the
location with `ARTCRAFT_CACHE_DIR`; the default is
`%LOCALAPPDATA%\artcraft-command-bridge\registry` on Windows,
`~/Library/Caches/artcraft-command-bridge/registry` on macOS, and
`$XDG_CACHE_HOME/artcraft-command-bridge/registry` (or `~/.cache/...`) on Linux.

A cache hit removes the CLI process from discovery, but it does not shrink the
response: the token cost is the returned command list, not where it was read
from. Use `filter` and `limit` to keep that list small.

Registries have outgrown a small capture buffer — VectorCraft ships ~1.4 MB of
JSON, SolidCraft ~1.0 MB, PhotoCraft ~468 KB. The bridge reads each registry in
full, and a read that fails to parse is never cached, so a broken read cannot
freeze an app at "no commands" until its binary changes.

### After installing or updating an app

The registry cache handles CLI changes automatically. The app **catalog** is
loaded when the bridge starts, so restart the MCP client after adding or
removing an app. Then call `artcraft_apps`: it lists all 20 entries and
`installed_count` reports how many are present. If an old list persists, check
which `server.js` the client launches — the process command line should point
at this checkout, not an old copy.

## Finding the CLIs

`artcraft_apps` reports what it found. The bridge probes, in order:

1. `ARTCRAFT_<APP>_CLI` — e.g. `ARTCRAFT_PHOTOCRAFT_CLI=/opt/craft/photocraft-cli`
2. `ARTCRAFT_HOME` and the official per-OS app roots
   (`%LOCALAPPDATA%\storytold\apps`, `~/.local/share/storytold/apps`,
   `~/Library/Application Support/storytold/apps`)
3. `PATH` (`<app>-cli`)
4. System install locations
   (`C:\Program Files\<App>Craft\`, `/Applications/<App>Craft.app/Contents/MacOS/`,
   `/usr/local/bin`)

Two apps do not use the plain `<App>Craft` folder on Windows: AniCraft installs
to `C:\Program Files\ArtCraft\AniCraft\` and Craft Anything to
`C:\Program Files\Craft Anything\`. Both are probed.

Apps that are not installed are reported as such and skipped — the bridge never
fails as a whole because one app is missing.

## Scope and limitations

- **20 Crafting Apps.** Eighteen are driven by the `commands` + `run`/`batch`
  model. StencilCraft uses `run` too, but takes an input document plus
  repeatable `--command` JSON flags and has no `commands` registry. Craft
  Anything is command-driven too, but every tool is its own subcommand, so it
  is exposed as a directory plus the escape hatch rather than through
  `artcraft_run`.
- **The bridge does not install, update, or launch GUI apps.** Use the ArtCraft
  Launcher or the apps' installers for that.
- **MailCraft and SolidCraft are community apps.** They ship in the signed
  ArtCraft Launcher catalog (by UCSLabs and tangency-labs) but are not on the
  public getartcraft.com lineup; they are wrapped here so the bridge can drive
  them, and on a machine without them they are simply reported as missing. The
  catalog also lists LoopCraft, BoxCraft and NoteCraft as nightly-only builds
  without a stable release, so the bridge does not wrap them.
- **`input`/`output` support varies:**
  - both: PhotoCraft, VectorCraft, SoundCraft, FilmCraft, FigCraft, EffectCraft,
    TextureCraft, MaterialCraft, AniCraft, MailCraft, SolidCraft, StencilCraft
  - run/file output: DesignCraft, GridCraft, DeckCraft, WordCraft, CADCraft
  - image output: PdfCraft (`--out` for render/image tools)
  - requires CLI-specific import/export flow: LightCraft
  - Craft Anything: no run form — use `artcraft_cli`
- **StencilCraft** requires `input` (a `.stencilcraft` document, or a Silhouette
  `.studio`/`.studio3` file) and `output` (`.svg`, `.svgz`, `.dxf`, `.gcode`,
  `.pdf`, `.png` or `.jpg`). Create a blank document first with `artcraft_cli`
  and `args:["make-starter","--out","FILE"]`. There is no `commands` registry;
  read engine commands from `artcraft_help` / the upstream docs and pass them
  as step IDs.
- **TextureCraft / MaterialCraft** use a batch JSON script. `output` saves the
  native project (`.tcraft` / `.sbs`); export PNG/EXR maps with
  `artcraft_cli export`.
- **AniCraft** takes the document first (`run <file|--sample> <script.json>`).
  Without `input` it runs on the sample animation. Its script entries are
  `{cmd, params}`.
- **SolidCraft** saves the native design (`.sc`) for `output` ending in `.sc`,
  and exports a mesh (STL/OBJ/3MF) for any other extension.

## Why not an existing tool?

- **[eznix86/mcp-gateway](https://github.com/eznix86/mcp-gateway)** (MIT) — a
  general-purpose gateway with the same idea, but it aggregates *MCP servers*,
  so the Crafting App servers still have to be running as upstream
  processes, and its `search` is text-similarity rather than an exact registry
  lookup.
- **[ai-2070/claude-storytold-skills](https://github.com/ai-2070/claude-storytold-skills)**
  (MIT) — a Claude Code plugin whose per-app skills use grep over generated
  reference catalogs. Same goal, different layer: it still registers every
  app's MCP server with `claude mcp add`, so the tool schemas stay resident.
- **[smyrgeorge/artcraft-toolbox](https://github.com/smyrgeorge/artcraft-toolbox)**
  (Apache-2.0) — a suite *manager* (install, verify, update, launch). It is
  complementary: the toolbox gets the apps onto your machine, this bridge
  makes them pleasant to drive.

## Development

```sh
npm test                          # adapters + bounded I/O + MCP + token tests
npm run test:adapters              # per-app argv and temp-file safety
npm run test:exec                  # streaming capture and UTF-8
npm run test:output                # native/export file creation
npm run test:registry             # cache miss then cache hit
npm run test:token                # list/describe, truncation, base64, preview
node tools/sync-registry.js       # pull command registries into the local cache
node tools/probe-mcp.js           # probe every app's MCP handshake + tool count
node tools/schema-size.js         # measure schema weight, refresh registry snapshots
node tools/agg-test.js            # end-to-end self-test of the bridge
node tools/per-app-verify.js      # verify each app's run argv is accepted
node tools/cursor-launch-check.js # start the bridge the way a client would
```

Zero runtime dependencies; Node ≥ 18.

Design notes: [token optimization plan](docs/token-optimization-plan.md) (implemented).

## License

MIT — see [LICENSE](LICENSE). See [NOTICE](NOTICE) for trademark attribution.
The Crafting Apps themselves are open source (MIT OR Apache-2.0) and are
developed at [github.com/storytold](https://github.com/storytold).
