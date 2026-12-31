# CLI

将 UTF-8 JSON IR 从文件或标准输入交给公开 schema、provider、Reconciler 和 renderer，输出诊断、SVG 或 PNG。CLI 负责命令行、文件 I/O、退出码和回执；图形能力回到所属领域包，意图识别与风格指导由下游产品负责。随包 Skill 描述本版本的输入与工具，不另存 schema。

CLI 输出默认只保留满足请求和契约所需的最少内容，不做排版格式化；仅对明确供人阅读的内容按需格式化。

## 领域术语与包级命名

| 术语                                        | 含义与包内命名约束                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `doctor` / `schema` / `validate` / `render` | 四个封闭 CLI 子命令，分别负责运行时探测、输入侧 JSON Schema 查询、Scene IR 试编译校验与 SVG / PNG 输出                         |
| `receipt`（`--json`）                       | 单行机器可读 JSON 回执（`receiptVersion: 1`，含 `command` / `ok` / `errors` / `warnings` / `artifacts` / `data`），对应退出码  |
| `PreparedDiagram`                           | Node API 与 CLI 共用的一次性试编译快照（`{ scene, warnings, theme, measurer }`），不持有活跃 Reconciler 会话                   |
| `RenderTarget` / `artifact`                 | `render` 由 `-o` / `--output` 解析的去重输出目标（`svg` / `png`），经原子替换写出并在回执 `artifacts` 中记录路径、格式与字节数 |
| `describeSchema` / `selectSchema`           | 基于已安装包 `manifest.json` 的渐进 Schema 查询引擎，按 `path` / `depth` 投影并共享 `$defs`（CLI 输出上限 32,000 字符）        |

## 本地联调

日常开发可以直接运行源码测试；用户说「本地联调」时，验证的是从当前工作区打包、安装后实际可用的 CLI。

新建或复用 `retikz-cli-playground` 时，在其根目录创建或补齐 `.vscode/settings.json`，核对 `"git.enabled": false`、`"git.autoRepositoryDetection": false` 和 `"git.repositoryScanMaxDepth": 0`，避免 VS Code 收录样本仓库。保留其他设置，不向样本项目写入该配置；样本归档至 `runs/` 并完成验收后，及时清理其临时作答目录（或至少移除其中的 `.git` 与 `node_modules`）。

1. **全量备包。** 默认从当前工作区构建 CLI、全部接入包及其 Retikz 依赖（含可选包和传递依赖），用 `pnpm pack` 逐包打包。临时包名以打包日期结尾（`<包名>-<版本>-YYYY-MM-DD.tgz`，不改发布版本）。在测评侧记录每包对应的 Git 提交、构建输入（含未提交改动）、包和 Skill 内容摘要。
2. **隔离安装。** 在仓库外的 `retikz-cli-playground` 集中存放 `artifacts/`，外层不初始化 Git，不入库。用本地 tarball 安装全套包。传递依赖也须解析到对应本地包，不用全局 CLI、源码链接或线上同版本替代。运行 `pnpm exec retikz doctor --json`，核对版本、文本测量后端和输出格式。
3. **验证本次改动。** 始终用测试项目的 `pnpm exec retikz` 运行相关命令。联调 Core Skill 时，例如先查 `schema core node`，再用 `validate` 和 `render` 处理已安装的 `@retikz/core` 包内的 `skills/retikz-core/examples/showcase.json`，不使用源码目录里的副本。
4. **报告结果。** 给出实际运行的命令、验证结果和产物路径；验收绘图效果时，展示生成的图。

### Agent 盲测

包级题集、集中评分和迭代按 [CLI 集成测评](../../../.agents/skills/test/task/SKILL.md) 执行。凡涉及 CLI 相关内容调整（含随包 Skill），完成后主动询问用户是否按 [CLI 变更 AB 对照](../../../.agents/skills/test/task/comparison.md#cli-变更-ab-对照) 并发执行三组对照（SVG 直出、CLI 修改前、CLI 修改后）。

每份 SVG / CLI 样本在 playground 内新建目录，单独 `git init`，使用相同的最小 `package.json` 基线和仅含 `node_modules/`、`/.git/` 的 `.gitignore`。只给 CLI 组安装本地包并注册入口。普通及含隐藏文件的项目搜索不得展开依赖或 Git 元数据，不修改宿主搜索命令，不限制按路径读取。

获准后用全新会话。用 `create_session` 时指定该项目为 `workspace`、`worktree: false`，不用共享源码工作区的 subagent。工作目录不是权限沙箱；需要强隔离时用受限账户或容器。

### 派遣前必检

主 agent 每次派遣前逐项核验并留证。**任一项不通过或无法核实，先重新配置环境，再从头复检；全部通过才派遣。** 冒烟不计入作答。

1. **项目干净。** 在作答沙箱运行[项目检查](../../../.agents/skills/test/task/SKILL.md#作答项目)，核对宿主生效上下文（含上级指令、用户配置、记忆及自动加载项）。除项目基线、正常安装产物、唯一入口注册和必要原始输入外，不带 Retikz 或环境提示、开发规范、父会话、题库、示例答案、历史产物或测评脚本。备包、冒烟和计量资料放在作答项目外。
2. **全包最新。** 逐包核对日期后缀、内容摘要、实际安装内容和目标快照（默认当前工作区，A/B 各用对应版本）。跨日须查打包提交至目标提交的 Git 记录与差异，覆盖包源码、随包 Skill、构建配置和依赖。无论是否同日，均核对输入摘要及暂存、未暂存和未跟踪改动。无变化才复用；缺日期、有变化或证据不足则重建受影响包、重新打包安装。不得仅凭日期或版本号放行。
3. **真实接入。** 用作答者的实际沙箱、工作目录、权限和环境变量执行 `node --version` 与项目本地 `retikz doctor --json`，核对回执并验证允许范围内的包指南可读（隔离模式下同时核验非允许包的 `skills/` 在环境中不存在）；主进程检查不能替代。按宿主机制只注册安装版 `retikz` 入口，确认可发现的 Retikz Skill 仅此一个；不预载领域指南，不用提示词代替注册。
4. **只发题面。** 核对实际派发消息仅含用户提示词，不追加环境说明、包清单、路径、命令、操作顺序、交付模板或追问引导。由作答者自行发现和使用能力；环境正常却未发现时，优先优化 CLI Skill，不给题面补提示。

## 文档同步

修改 `@retikz/cli` 或任一领域包随包 Skill 后，按改动面同步 `apps/docs`（中英文成对更新）：

- **命令、选项、回执、退出码、限制或 Node API 变化**：同步 `apps/docs/src/modules/docs/contents/kernel/packages/cli/`（总纲、`usage`、`commands`、`node-api`）；若涉及包入口结构或依赖变化，同步 `cli-package-overview.tsx` 及 `.i18n.ts`。
- **根导出签名、类型或 JSDoc 变化**：同步 `apps/docs/scripts/api-reference/cli{,.en}.ts`、`reference-groups.ts`（联合分支变更时同步 `branch-labels.ts`），重新生成 `kernel/packages/cli/reference/_includes/generated.{zh,en}.mdx`，不手改生成物。
- **随包 `skills/` 增删改文件或新包接入 `schema` 目录**：在 `apps/docs/src/modules/docs/components/mdx-content/package-skill/registry.ts` 维护 `?raw` 条目与双语 `description`，正文统一使用 `<PackageSkill skill="<name>" />`（不复制原文）；新领域包接入 CLI 时，同步该领域文档的技能页与 `kernel/packages/cli/skills/index.{zh,en}.mdx` 的「已接入的领域 Skill」表。
