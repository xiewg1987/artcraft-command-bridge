# artcraft-command-bridge

[English](README.md) · [简体中文](README.zh-CN.md)

**一个 MCP 服务器管住 20 个 [ArtCraft Crafting Apps](https://getartcraft.com/apps) —— 5 个工具顶替 734 个。**

`artcraft-command-bridge` 是一个驱动本机 ArtCraft CLI 的 MCP 服务器。它是**桥接器**，不是安装器或更新器：用 ArtCraft Launcher（或各 App 的独立安装包）安装和更新 App，然后让这个服务器通过 5 个工具把它们交给你的 agent。

每个 Crafting App 都自带 MCP 服务器。有的仍把每条引擎命令摊成独立工具，有的已经改成小型元工具集（AniCraft 5 个、LightCraft 16 个、SolidCraft 9 个）。20 个 App 的默认 MCP 服务器合计仍注册 **734 个工具 / 669.2 KB schema ≈ 17.1 万 token** 的常驻上下文，而且每轮请求都要重发一遍。这个桥接器把同一批引擎收进一个**目录**和一个**分发器**：

```text
734 工具 · 669.2 KB · ~171,000 token   →   5 工具 · 4.8 KB · ~1,200 token
```

2026-12-24 在 Windows 上实测：19 个带注册表的 App 已安装，再加上 StencilCraft 0.1.1 的便携版构建。19 个带注册表的 App 共暴露 **11,460 条命令 ID**。

---

## 为什么需要它

MCP 客户端会把一个服务器的工具清单**全量注册**。协议里没有“先只给名字、调用时再取 schema”这种模式 —— client 调一次 `tools/list`，就把每个工具的 `name` + `description` + `inputSchema` 永久留在系统载荷里。部分客户端有按需检索工具的机制，但那只覆盖 deferred 工具（定时任务、integrations），**不覆盖 MCP 服务器的工具**。

Crafting Apps 本身已经有一套非常适合做这件事的模型：

- `commands` —— 列出稳定命令 ID 及其参数
- `run` / `batch` —— 按 ID 执行

19 个带注册表的 App 在 2026-12-24 实测共 **11,460 条命令 ID**。StencilCraft 没有 `commands` 列表 —— 它通过可重复的 `--command` JSON 参数接收引擎命令；原厂 MCP 暴露的 734 个工具也只是同一批引擎的一个子集视图。所以这些工具不需要被摊平成 734 条并列项 —— 它们需要的是一份**目录**和一个**分发器**，这就是这个桥接器。

部分原厂 MCP 已经开始精简：AniCraft 默认只暴露 5 个元工具（`anicraft_commands`、`anicraft_run`、`anicraft_run_script`、`anicraft_document`、`anicraft_render`），LightCraft 16 个，SolidCraft 9 个。PdfCraft 默认仍是 217 个细粒度工具，同时提供可选的 `pdfcraft-cli mcp --compact`（17 个工具）。但这些模式各自为政，命名、发现和执行方式都不统一，上面按默认服务器统计的总量仍然成立。桥接器给每个 App 同一套 5 个工具和同一种发现/执行方式。

## 快速开始

### 1. 安装 App

按需安装 —— 见 [getartcraft.com/apps](https://getartcraft.com/apps)。推荐用 ArtCraft Launcher，它会安装全部 App 并保持更新。每个 App 会装一个 `<app>-cli` 可执行文件。

桥接器本身不安装、不更新 App。App 升级只会让对应注册表缓存失效，不会修改桥接器代码。

### 2. 注册 MCP 服务器

OpenCode（`~/.config/opencode/opencode.json`）：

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

其他 MCP 客户端（`mcpServers`）：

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

或者全局安装：

```sh
npm install -g artcraft-command-bridge
```

npm 包会一并发布 `skills/artcraft/SKILL.md`。如果客户端不会自动发现包内
skill，请把该目录复制或链接到客户端配置的 skills 目录。

### 3. 重启并确认

重启客户端让工具加载。然后调用 `artcraft_apps`：它会列出全部 20 个 App，`installed_count` 表示本机实际安装了几个。

## 5 个工具

| 工具 | 作用 |
|---|---|
| `artcraft_apps` | 默认只返回已安装/缺失列表；`detail:"full"` 才带版本、路径和用途。 |
| `artcraft_commands` | 列命令 ID 或 describe 精确 ID；列表模式只返回 ID，参数长度有上限，注册表本地缓存。 |
| `artcraft_run` | 按 ID 顺序执行命令。结果精简、输出截断、base64 替换，可选预览图。 |
| `artcraft_cli` | 逃生舱 —— 透传任意子命令，带输出截断和图片预览。 |
| `artcraft_help` | 某 App 自己的 `--help` 全文。 |

## Token 优化

默认路径按上下文成本做了约束：

- `artcraft_commands` 默认是**列表模式**（`limit:10`，只返回命令 ID）。filter 命中 ≤3 条时直接给 `params`；更宽的查询保持精简。用 `ids:[...]`（最多 6 个）只为准备执行的命令取参数，单条参数默认最多 2,400 字符。
- `artcraft_run` 有解析出的 `results` 时不再重复返回原始 `stdout`；需要时传 `include_stdout:true`。原始输出默认最多 6,000 字符，结构化结果默认最多 8,000 字符，全文写入临时文件。
- 超长 base64/图片字符串会替换为紧凑的 `omitted` 描述。
- 图片预览**默认关闭**。需要视觉验收时显式传 `preview:"auto"` 或 `"image"`；最多 1 张，最长边超过 1,024px 或文件超过 4MB 时只返回警告。
- MCP 文本内容是紧凑 JSON；重复的 `structuredContent` 默认关闭。只有客户端确实依赖它时才设置 `ARTCRAFT_STRUCTURED=1`。

## 20 个 App

| App | 适合做什么 | `run` 风格 | 注册表 |
|---|---|---|---|
| **PhotoCraft** (`photocraft`) | 像素编辑、图层、蒙版、PSD | `cmd-params` | `commands --json` |
| **LightCraft** (`lightcraft`) | RAW 显影、选片、批量变体 | `positional` | `commands --json` |
| **VectorCraft** (`vectorcraft`) | Logo、图标、路径、印刷矢量 | `cmd-params` | `commands --json` |
| **AniCraft** (`anicraft`) | 2D 矢量动画、补间、时间轴、GIF | `script-json-cmd` | `commands`（JSON） |
| **FigCraft** (`figcraft`) | UI 界面、组件、原型 | `script-json` | `commands --json` |
| **DesignCraft** (`designcraft`) | 多页印刷、主页、PDF/X | `cmd-inline-eq` | `commands`（JSON） |
| **GridCraft** (`gridcraft`) | 表格、公式、图表 | `cmd-inline-eq` | `commands --json` |
| **SoundCraft** (`soundcraft`) | 音频剪辑、播客、混音/母带 | `cmd-inline-eq` | `commands`（文本表） |
| **DeckCraft** (`deckcraft`) | 幻灯片、pptx | `cmd-inline-eq` | `commands`（文本表） |
| **WordCraft** (`wordcraft`) | 长文档、报告、docx | `cmd-inline-eq` | `commands --json` |
| **CADCraft** (`cadcraft`) | 2D CAD 制图、尺寸、DXF/DWG | `cmd-inline-sp` | `commands`（JSON） |
| **SolidCraft** (`solidcraft`) | 3D 实体、STEP 图纸、STL/OBJ 导出 | `script-json` | `commands`（JSON） |
| **EffectCraft** (`effectcraft`) | 动态图形、关键帧、合成 | `positional` | `commands --json` |
| **FilmCraft** (`filmcraft`) | 视频时间线、剪辑、字幕、MP4 | `script-jsonl` | `commands --json` |
| **TextureCraft** (`texturecraft`) | 3D 贴图集、绘制、烘焙 | `batch-json` | `commands`（文本表） |
| **MaterialCraft** (`materialcraft`) | 程序化 PBR 材质、节点图 | `batch-json` | `commands`（JSON） |
| **PdfCraft** (`pdfcraft`) | PDF 合并/拆分、表单、OCR、脱敏 | `tool-script` | `tools` |
| **StencilCraft** (`stencilcraft`) | 刻字膜、模板、激光切割准备 —— kerf、拼版、SVG/DXF/G-code | `command-flags` | `--help`（无 `commands`） |
| **MailCraft** (`mailcraft`) | 邮件、联系人、日历、邮箱文件 | `cmd-inline-eq` | `commands --json` |
| **Craft Anything** (`craft-anything`) | 逆向理解陌生的二进制/App/网站 | `cli-only` | `commands`（JSON） |

风格速查：

```text
cmd-params      --cmd <id> --params <json>        PhotoCraft, VectorCraft
cmd-inline-eq   --cmd <id>={<json>}               DesignCraft, GridCraft, SoundCraft,
                                                   DeckCraft, WordCraft, MailCraft
cmd-inline-sp   --cmd '<id> <json>'                CADCraft
positional      <id> <json>                       LightCraft, EffectCraft
script-json     run <script.json>                 FigCraft, SolidCraft
                                                   ({command, params})
script-json-cmd run <doc> <script.json>           AniCraft（{cmd, params}）
script-jsonl    run <script.jsonl>                FilmCraft（{id, params}）
batch-json      batch <script.json>               TextureCraft, MaterialCraft
                                                   ({open, steps, save})
tool-script     run --script steps.json           PdfCraft（{tool, args}）
command-flags   run --in <doc> --command <json>   StencilCraft（{command, params}，
                ... --export <out>                可重复）
cli-only        <tool> [args]                     Craft Anything（一个工具一个
                                                   子命令，没有 run 形态）
```

注册表说明：

- `commands --json` 是首选形态。
- CADCraft/DesignCraft 会把 `--json` 当过滤词并返回 `[]`；MaterialCraft 把 `--json` 当未知选项。桥接器会回退到纯 `commands`。
- AniCraft 把 `--json` 当成需要取值的开关会直接报错；它的纯 `commands` 本来就输出 JSON。
- DeckCraft/SoundCraft/TextureCraft 输出纯文本表。
- PdfCraft 没有 `commands`；桥接器把它的 `tools` 列表归一化成同样的形状。
- StencilCraft 也没有 `commands`；`artcraft_commands` 返回它的 `--help` 用法。引擎命令（`shape.add-rect`、`query.node-count`……）通过可重复的 `--command '{"command":"<id>","params":{...}}'` 传入，`run` 必须带 `--in` 和 `--export`。命令集见上游 [docs/mcp.md](https://github.com/storytold/stencilcraft/blob/main/docs/mcp.md)。
- Craft Anything 把工具 ID 叫 `command`、标题叫 `title`、摘要叫 `summary`；桥接器映射成 `id` / `label` / `description`。
- MailCraft 只有加 `--print` 才往 stdout 写结果；桥接器会自动带上。

## Craft Anything 是另一种形态

Craft Anything 不是 `commands` + `run` 引擎，而是一个 agent 前端：**每个工具都是自己的子命令**（`core-target-open`、`core-session-show`……），没有脚本可以交给桥接器。

所以桥接器把它当作 `cli-only`：

- `artcraft_commands` 给出它 334 个工具的目录 —— ID、标题、摘要、所属 toolset。
- `artcraft_cli` 原样执行单个工具，例如
  `{"app":"craft-anything","args":["core-session-show","--format","json"]}`。
- `artcraft_run` 会拒绝它，并指向逃生舱。

单个工具的参数不在注册表里；用 `artcraft_help` 传 `args:["core-target-open","--help"]` 读。哪些工具当前可用取决于已装的引擎和 Clean room / Deep 模式 —— 跑 `artcraft_cli` 的 `args:["capabilities"]` 查。

## 用法示例

```jsonc
// 只列匹配的命令 ID（宽查询，不把参数塞进上下文）
{ "app": "figcraft", "filter": "node", "limit": 10 }

// 只为准备执行的命令取完整参数
{ "app": "figcraft", "ids": ["node.create"] }

// 建一个画板
{
  "app": "figcraft",
  "steps": [
    { "id": "node.create", "params": { "type": "frame", "name": "Hero", "width": 1200, "height": 800 } }
  ],
  "output": "D:/out/hero.figcraft"
}

// 导出（不是命令 ID —— 走逃生舱）；preview 会附上这张 PNG
{
  "app": "figcraft",
  "args": ["export", "hero.figcraft", "-o", "hero.png", "--format", "png", "--node", "Hero"],
  "preview": "auto"
}

// 在动画舞台上画一笔并保存文档
{
  "app": "anicraft",
  "steps": [
    { "id": "draw.rect", "params": { "x": 10, "y": 10, "w": 80, "h": 40 } }
  ],
  "output": "D:/out/scene.anicraft"
}

// 画一层贴图并保存原生工程（batch-json 风格）
{
  "app": "texturecraft",
  "steps": [
    { "id": "layer.add.fill", "params": { "name": "Base", "color": "#c94f3d" } }
  ],
  "output": "D:/out/armor.tcraft"
}

// 生成一个程序化材质包（batch-json 风格）
{
  "app": "materialcraft",
  "steps": [
    { "id": "graph.seed", "params": { "seed": 7 } }
  ],
  "output": "D:/out/brick.sbs"
}

// 建一个实体并导出网格
{
  "app": "solidcraft",
  "steps": [
    { "id": "sketch.create", "params": { "plane": "XY" } }
  ],
  "output": "D:/out/part.stl"
}

// 准备一个模板并导出切割几何（必须先有输入文档；
// 用 artcraft_cli args:["make-starter","--out","D:/out/starter.stencilcraft"] 生成）
{
  "app": "stencilcraft",
  "input": "D:/out/starter.stencilcraft",
  "steps": [
    { "id": "shape.add-rect", "params": { "x": 10, "y": 10, "width": 20, "height": 10 } },
    { "id": "query.node-count", "params": {} }
  ],
  "output": "D:/out/cut.svg"
}

// Craft Anything：一个工具一个子命令
{
  "app": "craft-anything",
  "args": ["core-session-show", "--format", "json"]
}
```

## 注册表缓存与更新

`artcraft_commands` 不再每次调用都启动 CLI。每个 App 第一次读取时拉一次注册表并写到本机缓存，之后直接从磁盘读。缓存 key 是 CLI 的**路径 + mtime + size**，App 升级后会自动失效。

```sh
artcraft-sync-registry                 # 全局安装后的命令
node tools/sync-registry.js            # 或在仓库里运行
node tools/sync-registry.js --check    # 只补缺失/过期的
node tools/sync-registry.js --app figcraft pdfcraft
node tools/sync-registry.js --clear    # 清空缓存
```

单个 App 需要强制重读时，给 `artcraft_commands` 传 `refresh: true`。缓存目录可用 `ARTCRAFT_CACHE_DIR` 覆盖；默认位置：Windows `%LOCALAPPDATA%\artcraft-command-bridge\registry`，macOS `~/Library/Caches/artcraft-command-bridge/registry`，Linux `$XDG_CACHE_HOME/artcraft-command-bridge/registry`（或 `~/.cache/...`）。

缓存命中省掉的是 CLI 进程，不会缩小返回内容：token 消耗取决于返回的命令列表，而不是它从哪里读出来。用 `filter` 和 `limit` 控制列表大小。

注册表已经涨过小缓冲：VectorCraft 的 JSON 约 1.4 MB，SolidCraft 约 1.0 MB，PhotoCraft 约 468 KB。桥接器会**完整读取**每一份注册表；解析失败的读数**不会进缓存**，所以一次坏读不会把某个 App 冻在“没有命令”状态直到它的二进制发生变化。

### 安装或更新 App 之后

注册表缓存会自动处理 CLI 的变化。但 App **目录**是在桥接器启动时加载的，所以新增或移除 App 后要重启 MCP 客户端。然后调用 `artcraft_apps`：它会列出全部 20 个条目，`installed_count` 表示本机实际安装了几个。如果仍看到旧列表，检查客户端启动的是哪个 `server.js` —— 进程命令行应该指向当前这份 checkout，而不是旧副本。

## 怎么找到 CLI

`artcraft_apps` 会报告探测结果。桥接器按顺序找：

1. `ARTCRAFT_<APP>_CLI` —— 例如 `ARTCRAFT_PHOTOCRAFT_CLI=/opt/craft/photocraft-cli`
2. `ARTCRAFT_HOME` 与官方各系统 App 根目录
   （`%LOCALAPPDATA%\storytold\apps`、`~/.local/share/storytold/apps`、
   `~/Library/Application Support/storytold/apps`）
3. `PATH` 里的 `<app>-cli`
4. 系统安装位置
   （`C:\Program Files\<App>Craft\`、`/Applications/<App>Craft.app/Contents/MacOS/`、
   `/usr/local/bin`）

Windows 上有两个 App 不用标准的 `<App>Craft` 目录：AniCraft 装在
`C:\Program Files\ArtCraft\AniCraft\`，Craft Anything 装在
`C:\Program Files\Craft Anything\`。两者都在探测范围内。

没装的 App 会被标成未安装并跳过 —— 少装一个不会让整个桥接器挂掉。

## 范围与限制

- **20 个 Crafting App。** 其中 18 个由 `commands` + `run`/`batch` 驱动。StencilCraft 也用 `run`，但必须带输入文档和可重复的 `--command` JSON 参数，没有 `commands` 注册表。Craft Anything 同样是命令驱动，但每个工具都是自己的子命令，所以它以「目录 + 逃生舱」的形式暴露，不走 `artcraft_run`。
- **桥接器不安装、不更新、不启动 GUI App。** 这些交给 ArtCraft Launcher 或各 App 的安装包。
- **MailCraft 和 SolidCraft 是社区 App。** 它们出现在已签名的 ArtCraft Launcher 目录里（分别由 UCSLabs、tangency-labs 维护），但不在 getartcraft.com 公开阵容里；这里照样接了，桥接器能驱动它们；没装的机器上它们只是显示为缺失。目录里还有 LoopCraft、BoxCraft、NoteCraft，都是没有稳定版的 nightly 构建，所以桥接器暂未接入。
- **`input`/`output` 支持情况不同：**
  - 两者都支持：PhotoCraft、VectorCraft、SoundCraft、FilmCraft、FigCraft、EffectCraft、TextureCraft、MaterialCraft、AniCraft、MailCraft、SolidCraft、StencilCraft
  - 运行/文件输出：DesignCraft、GridCraft、DeckCraft、WordCraft、CADCraft
  - 图片输出：PdfCraft（render/图片类工具使用 `--out`）
  - 需走各自导入/导出流程：LightCraft
  - Craft Anything：没有 run 形态 —— 走 `artcraft_cli`
- **StencilCraft** 必须提供 `input`（`.stencilcraft` 文档，或 Silhouette `.studio`/`.studio3`）和 `output`（`.svg`、`.svgz`、`.dxf`、`.gcode`、`.pdf`、`.png` 或 `.jpg`）。先用 `artcraft_cli` 加 `args:["make-starter","--out","FILE"]` 生成空白文档。它没有 `commands` 注册表；引擎命令从 `artcraft_help` / 上游文档查，作为 step ID 传入。
- **TextureCraft / MaterialCraft** 使用 batch JSON 脚本。`output` 保存原生工程（`.tcraft` / `.sbs`）；PNG/EXR 贴图导出走 `artcraft_cli export`。
- **AniCraft** 的文档参数在前（`run <file|--sample> <script.json>`）。不给 `input` 就跑在示例动画上；脚本条目是 `{cmd, params}`。
- **SolidCraft** 的 `output` 以 `.sc` 结尾时保存原生设计（`.sc`），其他扩展名导出网格（STL/OBJ/3MF）。

## 和现有方案的差别

- **[eznix86/mcp-gateway](https://github.com/eznix86/mcp-gateway)**（MIT）—— 思路一样的通用网关，但它聚合的是 **MCP 服务器层**，那 20 个 Crafting App 服务器还是得作为上游进程常驻，而且它的 `search` 是文本相似度，不是注册表精确查。
- **[ai-2070/claude-storytold-skills](https://github.com/ai-2070/claude-storytold-skills)**（MIT）—— Claude Code 插件，每个 App 一个 skill，用 grep 查生成的命令目录。同一目标，不同层次：它照样用 `claude mcp add` 把每个 App 的 MCP server 注册进去，schema 依然常驻。
- **[smyrgeorge/artcraft-toolbox](https://github.com/smyrgeorge/artcraft-toolbox)**（Apache-2.0）—— 套件**管理器**（安装、校验、更新、启动）。两者互补：toolbox 负责把 App 弄到机器上，这个桥接器负责让它们好用。

## 开发

```sh
npm test                          # 适配器 + 有界 I/O + MCP + token 测试
npm run test:adapters              # 各 App argv 与临时文件安全
npm run test:exec                  # 流式捕获与 UTF-8
npm run test:output                # 原生/导出文件是否真正落盘
npm run test:registry             # 先 cache miss，再 cache hit
npm run test:token                # list/describe、截断、base64、预览
node tools/sync-registry.js       # 把命令注册表拉到本地缓存
node tools/probe-mcp.js           # 探测每个 App 的 MCP 握手 + 工具数
node tools/schema-size.js         # 量 schema 体量，刷新 registry 快照
node tools/agg-test.js            # 桥接器端到端自测
node tools/per-app-verify.js      # 验证各 App 的 run 参数是否被引擎接受
node tools/cursor-launch-check.js # 按客户端的方式启动桥接器
```

运行时零依赖；Node ≥ 18。

设计记录：[token 优化方案](docs/token-optimization-plan.md)（已实施）。

## 许可证

MIT —— 见 [LICENSE](LICENSE)。商标声明见 [NOTICE](NOTICE)。
Crafting Apps 本身是开源的（MIT OR Apache-2.0），开发于
[github.com/storytold](https://github.com/storytold)。
