# @retikz/plot 工作指南

全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，viz 组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责契约

- **解决的问题**：用可扩展的 grammar-of-graphics 把数据与可视化语义确定性地映射为 Core IR，而不依赖 chart type、framework 或 renderer
- **拥有的契约**：Plot IR / schema、channel / scale / coordinate / mark / guide / view 领域解析与 registries、Plot surface / typography / Axis / Legend 视觉 token、palette、style definition / preset / resolver / mapping / inspection、视觉 position adjustment、lowering、visualization provenance / locator
- **不拥有的能力**：Chart canvas / presentation / recipe token、宿主无关的数据模型与 transform 算法、跨领域 Legend 视觉结构 / 内部布局 / lowering、Core Theme 继承、Core IR / Scene 语义、SVG / Canvas 执行、`InputPlot` authoring、React / Vanilla adapter 与业务 dashboard 状态
- **输入与输出**：接收已形成的 `IRPlot`、Data view / datasets、plot definitions 与 lowering options，向 Standard 产生已经解析好的通用绘图输入，并输出 Core IR contribution、plot lineage / locator 和 diagnostics；不直接输出 DOM、SVG 或 Canvas
- **缺口流向**：通用数据能力下沉 `@retikz/data`；通用机制 / 几何能力下沉 core / math；被多个领域复用的绘图 composite 进入 `@retikz/standard`；完整图表 presentation 上移 Chart；`InputPlot` normalize、`PlotSource` / `InputPlotEmbed` 与输入接入进入 `@retikz/plot-vanilla`；React props / children 进入 `@retikz/plot-react`；只有依赖可视化语法轴的能力才进入 plot

新增或迁移可视化能力前，先按 [`plot-visualization-complete.md`](../_notes/architecture/plot-visualization-complete.md) 确认 Visualization Complete 与 Data / Drawing Complete 的交界。

## 领域术语与包级命名

| 术语                             | 含义与包内命名约束                                                                                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain` / `range`               | 比例尺输入定义域（数据空间）与输出值域（坐标或视觉空间）；数据域两端缓冲用 `domainPadding`，排除域推导用 `contributeToDomain`                                                    |
| `role` / `dimension`             | 坐标位置角色（规范前缀 `x` / `y` / `z`）；坐标与图元内部契约统一用 `role`，`PlotAxis` 公开绑定字段用 `dimension`                                                                 |
| `mark` / `guide`                 | 数据图元（封闭四类：`point` / `interval` / `path` / `link`）与辅助解释组件（`axis` / `legend`）；参考线/背景带复用普通 Mark（配 `contributeToDomain: false`），不另造 Annotation |
| `channel` / `lower`              | `channel` 仅做纯数据到视觉值映射（`ChannelDefinition`）；视觉值到 Core IR 发射扩展走 `mark.lower`（`MarkLowerDefinition`）                                                       |
| `anchorId`                       | 图元实例稳定可寻址锚点规则（`field` / `template` / `generator`），供外部标注与 `LinkMark` 目标引用                                                                               |
| `placement`（`edge` / `origin`） | 坐标轴定位模式；坐标系原生边统一用 `edge`（不用笛卡尔限定词 `side`），穿越交叉值用 `origin`，省略即自动推断                                                                      |
| `gap` / `padding`                | 相邻元素间距与避让最小清距统一用 `gap`（不用 `separation`）；外围或标签带到标题的留白用 `padding`                                                                                |
| `projection` / `interpolation`   | `projection` 区分坐标空间投影（`coordinate`）与屏幕直连（`screen`）；`interpolation` 控制极坐标等插值形态（`polar` 圆弧 vs `chord` 直弦）                                        |
| `viewId`                         | 多视图、分面或轨道组合中图元、坐标轴与定位器绑定目标坐标视图的统一标识（对应 `view.views[].id` 与 `view.defaultView`）                                                           |

## 分层

```text
shared/       无依赖共享词汇、纯函数、映射和工具类型
schemas/      Zod schema、Plot IR 类型真源与宿主属性键集合派生
contract/     coordinate / scale / mark / channel / runtime 等可视化扩展契约与公开类型
geometry/     纯领域几何与数值算法（曲线/单元投影、轴留白与文本几何、确定性抖动数学），零 registry / IR 默认值 / Core 场景树依赖
providers/    内置 definition / implementation、视觉 position adjustment、BUILTIN_* 与 registry merge
resolve/      消费 Source IR + 窄 resolve context，统一做 context determination、lookup、默认、优先级与领域校验，产出 Canonical / Effective / Resolution
pipeline/     按 compile -> lower 单向分离：compile/ 负责数据、视图/坐标收敛、位置调整、纯领域图元/图例编译（零 Core 场景树与运行时）；lower/ 负责 Core 场景树 IR 发射、Standard Legend 呈现下沉、Composite 桥接与正向定位事实收集；locator/lineage 仅消费正向事实与编译计划
```

- `shared` 不依赖其他 plot 层；跨层复用的纯函数和稳定词汇优先放这里。
- 依赖方向固定为 `shared -> schemas -> contract -> geometry -> providers -> resolve -> pipeline`；左侧不得反向依赖右侧。
- `schemas` 可被所有层依赖，但 schema 不读取实现层。
- `contract` 只定义薄作者扩展契约与公开类型；`geometry` 只包含纯领域几何与数值算法，不读取 registry、不解释 Source IR 默认值、不依赖 Core 场景树（仅允许消费 Core 纯值原语 `commandArcPointAt` / `commandArcSweep`）；`providers` 只提供薄内置 definition / implementation、`BUILTIN_*` 集合与内置/自定义 registry 合并，不拥有 pipeline dispatch、领域 apply 或 context resolve。
- `shared/`（`shared/parse.ts` 仅允许消费 Core 纯值枚举与叶子 Schema 例外）、`contract/`、`pipeline/compile/`、`pipeline/locator.ts`、`pipeline/lineage.ts`、`pipeline/diagnostics.ts`、`pipeline/provenance.ts`、`pipeline/source-fields.ts`、`pipeline/layer.ts`、`error.ts` 禁止直接运行时导入 `@retikz/core`（仅允许 `import type`）；`providers/` 仅允许消费 Core 纯值原语 `pathLabelPositionRatioOf`；Core 样式合并等宿主原语由 `resolve/` / `pipeline/lower/` 注入或消费。
- `resolve` 拥有 channel、scale、coordinate、mark、guide、theme、view 与 lineage 的 Source IR + context determination，以及 lookup、默认/级联、补全后校验和 Canonical / Effective / Resolution；全包非 `resolve/` 文件（含 `pipeline/**` 与包根 `index.ts` / `error.ts`）禁止声明、具名函数表达式命名或解构绑定 `resolve[A-Z]` 函数或变量（仅 `providers/**/registry.ts` 顶层导出的 `resolve*Registry` 例外）。
- `pipeline` 按单向两段划分：`pipeline/compile/` 使用纯编译选项（`PlotCompileDefinitions` / `PlotCompileOptions` / `PlotCompileLayoutOptions`，不含 `markLowers`），负责数据作用域准备、坐标/分面/位置调整收敛、纯领域图元编译（`CompiledMark` / `CompiledPathCurve`）与图例编译（`CompiledLegend`），产出 `CompiledPlotPlan`；`pipeline/lower/` 接收下沉入口选项（`PlotDefinitions` / `PlotsLoweringOptions` / `PlotLayoutOptions`），消费 `CompiledPlotPlan` 经统一一等公民 `MarkLowerDefinition` 发射 Core 场景树 IR、Standard `IRLegend`、Composite 候选缓存与封存告警，并通过正向 `PlotLocationCollector` 产出 `PlotLoweredFacts`；`pipeline/compile/` 禁止直接或经 barrel 间接依赖 `pipeline/lower/`、`pipeline/locator` 或 `pipeline/lineage`，且 `pipeline/compile/` 与 `resolve/` 均零类型环（由 AST 门禁通过 Tarjan SCC 全量校验）。
- Core 场景树 IR（`IRScene` / `IRScope` / `IRNode` / `IRPath` / `IRPathBase` / `IRStep` / `IRCoordinate` / `IRChild` / `IRNodeLabel` / `IRPathLabel` / `IRNodeDefault`）构造仅允许发生在 `pipeline/lower/`；其余层禁止导入（含 `import('@retikz/core').IR...`），仅保留一处 type-only 窄契约例外：`pipeline/lineage.ts`（`IRChild` 供公开 `PlotLineageLowerResult`）。
- 坐标空间几何投影（0D 点 `Position`、1D 曲线 `PathCommand[]`、2D 面 `CellGeometry`）统一采用「基于 `projectPoint` 的通用参数采样（含曲线拟合）兜底 + 复用 Core 开放几何原语的坐标系按需闭式优化覆写」；禁止在 Plot 契约中为特定内置坐标系写死封闭几何枚举，所有坐标系、图元（Point / Link / Path / Interval）与空间引导（Axis / Grid）均须经统一投影契约协作并由 `pipeline` 统一下沉为 Core IR。
- `contract/guide` 拥有坐标系无关的纯轴几何与布局契约（`AxisPointFrame`、`AxisGeometry`、`CoordinateAxisDescriptor`、`CoordinateAxisProjectionContext`、`CoordinateAxisLayout` 等）；`contract/coordinate` 拥有两段薄坐标定义（`domainPadding` / `initialRanges` / `projection` / `layout → createFrame` / 静态 `guides`）、纯空间只读 `CoordinateFrame`、二维面投影与一维曲线投影契约，以及坐标系空间引导桥接契约（`CoordinateGridLineContext`、`CoordinateGuideCapability` 等）；`contract/scale` 拥有不可变只读 `PositionScale`（`map` / `MappedRoleValue`，无 `setRange`）；`geometry/` 拥有坐标系无关的投影与采样实现、纯 `PathCommand` 组合算法、直线轴纯几何工厂（`geometry/axis/straight.ts`）、轴留白/文本包围盒几何及确定性抖动采样；`providers/guide` 提供坐标系无关的统一轴装配引擎（`assemble` / `config` / `tick-labels`）；`providers/coordinate` 提供内置坐标系定义、笛卡尔/极坐标运行时坐标帧构造、布局/轴溢出收敛、薄单轴几何适配（`projectAxis`）与通用曲轴兜底投影（`default-axis.ts`）；`resolve/guide` 统一负责刻度解析与抽样、轴维度/放置校验与单轴投影装配求解，以及图例通道绑定解析；`resolve/coordinate` 统一编排数据收集、不可变比例尺推导/重建与独立投影元数据（`CoordinateProjectionBinding`）；`pipeline/lower/guide` 消费 `CoordinateAxisLayout`、统一网格投影与 `CompiledLegend` 统一发射轴、网格与图例 Core `IRScope`。
- `providers/mark` 只拥有闭合内置图元的纯领域摆放与几何准备（字段收集、位置槽位提取与 Link 目标遍历统一归属 `resolve/mark`）；`providers/channel` 只经 `bind(ChannelBindingContext)` / `ctx.mapping.*` 声明纯数据映射视觉通道绑定（零 Core 场景树 IR 依赖，通过 `ValueChannelScaleDescriptor.legendForm` 自描述图例形态；诊断包装与叶子校验分别收口于 `resolve/channel` 与 `shared/parse`）；`providers/adjustment` 经 `bind(operation, { roles }) -> { measure?, adjust }` 声明薄位置调整定义；`pipeline/compile/mark` 与 `pipeline/compile/placement` 负责闭合内置图元纯领域编译与位置调整调度，`pipeline/lower/mark` 负责统一一等公民 `MarkLowerDefinition`（`BUILTIN_MARK_LOWERS` 与自定义 `replace`/`patch` 定义）的 Core IR 发射与声明级未消费通道告警。
- `view` 的 registry、arrangement policy/layout、facet panel 与相关 context determination 属于 `resolve/view`；pipeline 只消费其结果编排 frame / layout / lowering。
- `lineage` 的默认与有效选项属于 `resolve/lineage`；pipeline 只执行 lineage lowering / locator。
- `theme` 的内置 catalog、preset、token definition 与 registry merge 属于 `providers/theme`；Plot theme mapping、cascade、effective token 与 resolution 属于 `resolve/theme`。`scale`、`channel`、`mark` 遵循同一规则：definition / implementation / registry merge 在 providers，lookup、默认、校验与语义 determination 在 resolve。
- Plot Composite 从 Core context 消费 effective Theme；IRPlot 不重复 Core style / mode。省略 `style` 时使用随 `mode` 变化的 Plot 默认视觉基线；显式 `PlotThemeDefinition` 经 Plot registry 解析相对该基线的稀疏覆盖。`defaultPlot`、`plotRules`、colors 与 local guide / mark / scale config 按公开 cascade 覆盖该结果。resolver 接收 Core shared colors 并负责默认 palette，不在后续阶段无条件重写 palette
- `definitions.plotThemeDefinitions` 是 Plot lowering 的 runtime definition 入口。React / Vanilla adapter 必须将同一 option 传给 standalone、embedded 与 plain lowering；自定义 style 只返回相对默认 preset / Axis rules 的稀疏覆盖，缺少同名 definition 必须 fail-loud
- Plot canonical palette 使用 `plot.palette.*`；`data.palette.*` 不属于 Data 或 Plot 的公开 token namespace，不保留 alias 或双读。
- Chart 与其它上层只能传递 Plot 公开 token contract 或调用 Plot 公开纯 resolver，不得复制 Plot key、schema、preset、merge 或 resolved theme。
- `pipeline/locator` 仅消费 `pipeline/lower/` 正向产出的 `PlotLoweredFacts` 解析 datum / series 锚点（零 Core IR 遍历、零 Interval 重投影）；`contract/locator` 只放公开 locator 类型。
- 模块外 import 必须走目标 owner 的顶层 barrel（`../shared` / `../schemas` / `../contract` / `../geometry` / `../providers` / `../resolve` / `../pipeline`）；同 owner 内部可相邻导入，公共 API barrel 仅在有意裁剪表面时选择性导出，不从非 owner 模块转手导出。
- 新共享逻辑放到最小合理归属层；多个语法层都需要时优先下沉到更底层，或上移到 `@retikz/math` / `@retikz/core`。

改上述分层、依赖方向或 define-registry 能力前，先按根 AGENTS 读取 [分层规范](../../../.agents/skills/standard/layers/SKILL.md) 及对应层级 skill。

## 公共能力复用

- 几何坐标类型使用 `@retikz/math` 的 `Position`。
- core IR / Scene 类型从 `@retikz/core` 获取，不在 plot 内复制。
- title、entries、swatch / ramp / symbol、约束布局与 artifact 等通用 Legend 呈现使用 `@retikz/standard`；plot 只拥有 channel / scale / formatter、guide resolve、theme mapping、provenance / locator 与交互意图。
- 有限 / 无穷数值判断、字段解析、label 格式化、scale 解析等优先使用所属模块已有 helper。
- 通用数据模型、字段、transform / statistics / format 与 lineage 从 `@retikz/data` 获取；所有内置行数据变换由 Data 根入口提供，Plot 保留数据作用域与视觉消费，不复制 definition、registry 或 apply pipeline。
- 函数保持纯计算和 plain data；不要把 d3 scale 函数、class 实例、ReactNode 等放入 IR。

## Registry 规则

- 内置与自定义 definition 经同一 `resolveXxxRegistry` 合并，不写内置白名单分支；具体 provider lookup、fallback、默认与上下文诊断由 `resolveXxx` 负责。
- `contract/<层>` 放 `XxxDefinition`、`defineXxx`、`AnyXxxDefinition`、key extractor 和共享接口。
- `providers/<层>` 放内置 definition / implementation、注册清单和 `BUILTIN_*` 集合；不放领域 resolve、pipeline dispatch 或阶段级 apply。
- channel 按统一纯数据映射 `ChannelDefinition`（1:1 唯一注册，仅经 `bind` 产出 `evaluate` 与可选携带 `legendForm` 的 `descriptor`，零 Core 场景树依赖）组织内置与自定义实现；Mark 下沉扩展通过 `pipeline/lower/mark` 的 `MarkLowerDefinition`（`defineMarkLower` + `BUILTIN_MARK_LOWERS` + `buildMarkLowerRegistry` + `definitions.markLowers`）统一注册与消费；scale 只负责 scale family 与 `PositionScalePolicy`，不把通道消费逻辑塞进 scale。

## 公开 API

- `src/index.ts` 是包公开入口；新增公开能力必须评估 docs 同步。
- 子目录 `index.ts` 是模块边界；模块外 import 优先经过 barrel。
- 0.x 阶段可做破坏性命名 / schema 调整，但代码、测试、docs 必须一致。

## 测试

测试仅保留与 `src/` 对应的一级 owner 目录，不镜像更深嵌套目录：

- 包根公开面与防内部泄漏：补 `tests/index.test.ts`。
- 共享纯工具与 Core 叶子值原生校验等价性：补 `tests/shared/*.test.ts`。
- schema 自定义校验、互斥 union 与 JSON Schema 导出：补 `tests/schemas/*.test.ts`。
- 通道、坐标系、图元、位置调整与内置色板 provider 行为：补 `tests/providers/*.test.ts`。
- 主题、视图、比例尺、坐标系、刻度与目标解析：补 `tests/resolve/*.test.ts`。
- 数据接入、lowering、导轨、多视图、溯源、诊断与定位器闭环：补 `tests/pipeline/*.test.ts`。
- 共享编译 / 文本测量 / 跨包夹具放 `tests/helpers/`（`plot-spec-fixtures.ts` 被 `plot-react` / `plot-vanilla` 引用，保持导出稳定）。
