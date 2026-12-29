---
description: 移除 ChannelDefinition.deliver 与顶层 legend，确立纯数据映射通道契约与内置/外部一等公民统一的 MarkLowerDefinition 下沉协议
keywords: ChannelDefinition、MarkLowerDefinition、defineMarkLower、BUILTIN_MARK_LOWERS、buildMarkLowerRegistry、ValueChannelScaleDescriptor、PlotWarningCode、unconsumed-channel、Plot
---

# ADR-040：纯数据映射通道契约与统一 Mark 下沉协议

- 状态：Accepted
- 决策日期：2026-12-29
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标语法设计](../../../architecture/plot-design.md)、[ADR-023](./023-closed-mark-vocabulary.md)、[ADR-033](./033-channel-data-diagnostics-and-fallback.md)、[ADR-035](./035-plot-lowering-contract-decoupling.md)、[ADR-038](./038-thin-extension-contracts-and-naming.md)、[ADR-039](./039-plot-compile-lower-separation-and-locator.md)
- 修订：
  - 修订 [ADR-035](./035-plot-lowering-contract-decoupling.md) 与 [ADR-038](./038-thin-extension-contracts-and-naming.md)：移除 `ChannelDefinition.deliver`、`ChannelDelivery`、`ChannelDeliveryContext`、`ChannelDefinition.legend`、`ChannelTarget`、`createColorChannelDefinition` 与 `ColorChannelDefinitionOptions`，彻底纯化 `ChannelBindingContext`（收敛为 `{ field: ChannelBindingField, scale?, dataView, read, mapping }`，移出 `channel` / `target` / `mark` / `inferFieldType` / `palette`）并补齐对称的 `mapping.shape()`，闭合 `contract` / `providers` 最后的 Core 场景树 IR 与宿主耦合；
  - 补充 [ADR-023](./023-closed-mark-vocabulary.md)：保持四类封闭图元与编译管线不变，在下沉边界建立内置与外部一等公民统一的 `MarkLowerDefinition` 协议；
  - 扩展 [ADR-033](./033-channel-data-diagnostics-and-fallback.md)：新增绑定级告警码 `PlotWarningCode.UnconsumedChannel`；
  - 细化 [ADR-039](./039-plot-compile-lower-separation-and-locator.md)：分离纯编译选项（`PlotCompileOptions`）与下沉选项（`PlotsLoweringOptions`），保持严格 `compile → lower` 单向零反向依赖。

## 背景与目标

`compile → lower` 分层确立后，通道与图元下沉边界仍遗留三类矛盾：

1. **通道层与 Core 场景树耦合**：`ChannelDefinition.deliver` 迫使 `contract` / `providers` 感知 `IRNode`、`IRPath`、`IRNodeLabel`、`IRPathLabel` 并直接写回宿主属性。
2. **可选 `deliver` 导致二元分裂与静默黑洞**：内置通道分裂为带 `deliver`（15 个）与纯语义两套心智模型；外部注册省略 `deliver` 的自定义通道无人消费且无告警；非颜色通道图例形态挂在 `ChannelDefinition.legend`，迫使图例解析二次反查注册表。
3. **内置下沉与扩展割裂**：逐通道 `deliver` 无法联动多通道决策，也无法复用内置定位/投影/调整能力以统一协议发射自定义或复合 Core 子树。

**目标**：让 Channel 只负责「数据 → 视觉值 + 可选图例描述符」，将「视觉值 → Core 场景树」的下沉所有权统一收归 `MarkLowerDefinition`，使四类内置下沉器与外部自定义下沉器成为同一契约下的一等公民。

## 核心决策

### 1. 纯化 `ChannelDefinition` 与图例形态自包含

- **纯映射契约与无宿主上下文**：`ChannelDefinition<T>` 仅保留 `{ channel, bind }`，移除 `deliver`、`legend`、`ChannelDelivery`、`ChannelDeliveryContext`、`ChannelTarget`、`createColorChannelDefinition` 与 `ColorChannelDefinitionOptions`。`ChannelBindingContext` 收敛为 5 个纯数据映射成员 `{ field: ChannelBindingField, scale?, dataView, read, mapping }`（移除 `channel` / `target` / `mark` / `inferFieldType` / `palette`）；`ChannelMappingCapabilities` 移除 `palette` 并新增与 `paint()` 对称的 `shape()` 能力（内部闭包消费主题 `palette.shape`）。原 15 个内置 `deliver` 通道转为纯映射通道（3 个按宿主分叉的内置标签通道收归内部宿主覆写表），由内置 `MarkLowerDefinition` 消费。
- **准入边界分层**：
  - Schema 入口拒收（`ZodError`）：`encodings.channels` / `encodings.label.channels` 中的内置保留通道名，以及 `path` / `link` 标签上的节点专属内置通道（`placement`、`rotate`）；
  - Resolver 运行时拒收（`ChannelInvalid`）：坐标系单元投影伴生通道（如 `polar.pull`）出现在 `encodings.label.channels`、非单元投影图元或不匹配坐标系下。
- **图例形态自包含**：`ValueChannelScaleDescriptor` 与 `NumericChannelOptions` 新增可选 `legendForm?: LegendForm`（与 `ColorScale.legendForm` 对称）。图例解析仅消费 `ChannelScaleDescriptor`；显式声明图例但缺失 `legendForm`，或同一图例查询汇总到互不相同的 `legendForm`（含存在/省略混杂）均抛 `GuideInvalid`。

### 2. 编译/下沉选项分层与统一 `MarkLowerDefinition` 协议

- **严格单向分层**：`PlotCompileDefinitions` / `PlotCompileOptions`（归属 `pipeline/compile/`）不含 `markLowers` 且零 Core 场景树依赖；`PlotDefinitions` / `PlotsLoweringOptions` 与 `buildMarkLowerRegistry` 归属 `pipeline/lower/` 并从包根导出。
- **序列化引用与参数安全**：
  - 四类 `MarkSchema` 新增可选 `lower?: string | { name: string; params?: JsonObject }`（100% JSON 可序列化）；省略与显式传入同名内置保留名（`'point' | 'interval' | 'path' | 'link'`）等价；内置保留名传 `params` 抛 `LayoutInvalid`。
  - `defineMarkLower` 编译期关联 `parseParams` 返回类型与回调 `params`，运行时不可逆闭包封装 `parseParams`（`patch` 经内部 `WeakMap` 每次图元下沉仅解析一次）；返回的 `MarkLowerDefinition` / `AnyMarkLowerDefinition` 不暴露 `parseParams`，阻断裸对象或对象展开绕过校验。
  - 注册存在性、内置带参拒收与宿主兼容性在**声明级**前置校验（含空数据或 `compiledMark === null` 场景）。
- **一等公民注册与框架托管**：
  - 四类内置下沉器作为 `BUILTIN_MARK_LOWERS`（`mode: 'replace'`）与外部定义经 `buildMarkLowerRegistry` 统一合并；重复或撞内置保留名抛 `ProviderDuplicate`。
  - 框架前置解析 `link` 符号目标与 `path` 曲线为 `IRStep[]`，按项/分段索引提供绑好精确行游标的 `readItemChannel` / `readItemLabelChannel`（与 `path` 专用 `readSegmentPaint`），不暴露原始 `MarkChannels.values`、`locationCollector` 或 `ProvenanceContext`。
- **结构化输出协议（`mode: 'replace'`）**：
  - 返回 `null`、`entries`、`{ defaults?, entries }` 或 `{ defaults?, groups }`（支持顶层与分组两级 `IRScope.defaults`）。
  - 每条 `MarkLowerEmittedEntry` 携带 `itemIndex`、非空 `children`、可选原始索引映射 `labels`、`locatorPosition`、`anchorTarget`、`series`。非法越界/重复 `itemIndex`、空 `children` 或游离 `anchorTarget` 抛 `LayoutInvalid`。
  - 框架按发射顺序统一附加 `datumProvenance` 与 `anchorId`（未发射项不注册锚点，下游符号引用维持 `Missing mark target key` fail-loud）、收集正向 `PlotLoweredFacts` 并包裹外层图元作用域；`path` 部分发射时对已发射分段 `rowIndices` 求并集过滤坐标锚点与 `RenderedPathScopeFact`。
- **局部插入（`mode: 'patch'`）**：
  - 按宿主收窄的三支联合 + `NonEmptyReadonlyArray` 静态排除空 `marks`、空 `patch` 与宿主错配；`WithMarkLowerParams` 分布保真 `Path` 分段与 `Link` 实例专有字段。
  - 先执行同名内置 `replace` 产出默认条目与 `labels`，再在 `PlotLoweredFacts` 采集前按条目及 `entry.labels` 原始索引调用补丁（标签补丁经 `structuredClone` 草稿事务隔离，抛错不污染原对象）。

### 3. 绑定级未消费自定义通道告警（`unconsumed-channel`）

- 新增 `PlotWarningCode.UnconsumedChannel = 'unconsumed-channel'` 并纳入 `DEFAULT_PLOT_WARNINGS`。
- 仅在以下情况豁免告警：（1）图元级 `encodings.channels` 命中当前坐标系 `cellChannels`；（2）所在图元解析为外部 `MarkLowerDefinition` 且对应绑定面有消费处理器（`replace` 全豁免；`patch` 须声明匹配当前宿主的 `node`/`path` 或 `nodeLabel`/`pathLabel`）。
- 在最终非静音下沉阶段按声明级检查（不因空数据或 `bind` 返回 `undefined` 漏报），按 `(markIndex, channel, labelIndex?, code)` 去重，固定产出 `count: 1`、`sampleRowIndices: []`（消息不追加行数），路径桥接以 `labelIndex !== undefined` 区分标签路径。

## 公开契约与源码归属

以下契约归属 `@retikz/plot` 并从 [src/index.ts](../../../../plot/src/index.ts) 导出（详尽 TS 签名以源码为准）：

| 模块          | 公开符号 / 变更                                                                                                                                                                                                                                                                                                                                                                                            | 源码位置                                                                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 纯通道契约    | `ChannelDefinition`、`AnyChannelDefinition`、`ChannelBindingContext`、`ChannelBindingField`、`ChannelMappingCapabilities`（+`shape()`、-`palette`）、`ValueChannelScaleDescriptor`（+`legendForm`）、`NumericChannelOptions`（+`legendForm`）；移除 `ChannelDelivery`、`ChannelDeliveryContext`、`ChannelTarget`、`createColorChannelDefinition`、`ColorChannelDefinitionOptions`                          | [contract/channel/types.ts](../../../../plot/src/contract/channel/types.ts)、[contract/channel/define.ts](../../../../plot/src/contract/channel/define.ts) |
| Mark Schema   | `IRPlotMarkLowerReference`、`IRPlot*Mark.lower`                                                                                                                                                                                                                                                                                                                                                            | [schemas/mark/shared.ts](../../../../plot/src/schemas/mark/shared.ts)                                                                                      |
| 诊断告警      | `PlotWarningCode.UnconsumedChannel`（纳入 `DEFAULT_PLOT_WARNINGS`）                                                                                                                                                                                                                                                                                                                                        | [contract/diagnostics.ts](../../../../plot/src/contract/diagnostics.ts)                                                                                    |
| 选项分层      | 新增 `PlotCompileDefinitions` / `PlotCompileOptions`；`PlotDefinitions`（+`markLowers`）与 `PlotsLoweringOptions` 归属 `lower`                                                                                                                                                                                                                                                                             | [pipeline/compile/types.ts](../../../../plot/src/pipeline/compile/types.ts)、[pipeline/lower/types.ts](../../../../plot/src/pipeline/lower/types.ts)       |
| Mark 下沉协议 | `defineMarkLower`、`MarkLowerDefinition`、`PatchMarkLowerDefinition`、`ReplaceMarkLowerDefinition`、`AnyMarkLowerDefinition`、`MarkLowerContext`、`MarkLowerOutput`、`MarkLowerEmittedEntry`、`MarkLowerEmittedGroup`、`MarkLowerEmittedLabel`、`MarkLowerCompiledInputByType`、`MarkLowerDatumPatchContext`、`MarkLowerPathSegmentPatchContext`、`MarkLowerNodePatchContext`、`MarkLowerPathPatchContext` | [pipeline/lower/mark/contract.ts](../../../../plot/src/pipeline/lower/mark/contract.ts)                                                                    |
| 内置与注册表  | `BUILTIN_MARK_LOWERS`、`buildMarkLowerRegistry`                                                                                                                                                                                                                                                                                                                                                            | [pipeline/lower/mark/registry.ts](../../../../plot/src/pipeline/lower/mark/registry.ts)                                                                    |

## 行为、失败语义与兼容性

| 场景                                                                                                                      | 语义 / 错误码                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `mark.lower` 省略或同名内置名                                                                                             | 经 `markLowerRegistry` 走内置 `replace`，与既有视觉、分组 `defaults` 提升、定位事实 100% 等价 |
| 注册表重名或撞内置保留名                                                                                                  | `RetikzPlotErrorCode.ProviderDuplicate`                                                       |
| `mark.lower` 引用未注册名（含空数据）                                                                                     | `RetikzPlotErrorCode.ProviderUnknown`                                                         |
| 内置保留名传 `params` / 宿主不兼容 / 非法 `MarkLowerOutput`（越界或重复 `itemIndex`、空 `children`、游离 `anchorTarget`） | `RetikzPlotErrorCode.LayoutInvalid`                                                           |
| `replace` 跳过项被下游 `LinkMark` 符号引用                                                                                | 保持 `Missing mark target key` fail-loud                                                      |
| 回调抛错（`parseParams` / `patch` / `lower`）                                                                             | `RetikzPlotError` 原样透传；其余异常包装保留 `cause` 与图元/标签位置                          |
| 图例缺 `legendForm` 或多绑定冲突                                                                                          | `RetikzPlotErrorCode.GuideInvalid`                                                            |
| 非法自定义/伴生通道绑定                                                                                                   | Schema 入口 `ZodError` 或 resolver `RetikzPlotErrorCode.ChannelInvalid`                       |
| 未消费自定义通道                                                                                                          | 最终非静音阶段触发 `PlotWarningCode.UnconsumedChannel`（`count: 1`、`sampleRowIndices: []`）  |

- **破坏性变更（`0.2.x` Alpha，无兼容层）**：直接移除 `ChannelDefinition.deliver`、`ChannelDefinition.legend`、`ChannelDelivery`、`ChannelDeliveryContext`、`ChannelTarget`、`createColorChannelDefinition`、`ColorChannelDefinitionOptions`，并将 `ChannelBindingContext` 瘦身为 `{ field: ChannelBindingField, scale?, dataView, read, mapping }`（`mapping` 移除 `palette`、新增 `shape()`）。外部 `mode: 'patch'` 在内置下沉完成（含 Point 切向旋转、Path `connectNulls` 样式合并）后执行，拥有最终覆盖权；内置 15 通道内部顺序不变。
- **多端等价性**：`IRPlotMark.lower` 随 `IRPlotMark` 同步暴露于 `@retikz/plot-vanilla`、`@retikz/plot-react` 与 `@retikz/chart`，`definitions.markLowers` 统一经 `PlotsLoweringOptions.definitions` 注入，不新增仅限 React 的函数型 props 旁路。
