---
description: 统一 Plot 通道的静态配置报错与行级数据异常告警回退语义，提供可配置启用列表的聚合诊断契约
keywords: PlotWarningCode、PlotWarning、PlotsLoweringOptions、DEFAULT_PLOT_WARNINGS、encodings、properties、fallback、diagnostics、label、position
---

# ADR-033：通道数据异常的诊断与回退语义

- 状态：Accepted
- 决策日期：2026-12-22
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)
- 修订：[020](./020-mark-encoding-properties.md) 与 [022](./022-label-encoding.md) 的字段值缺失／非法失败语义及固定属性回退规则；承接并统一 [030](./030-path-endpoint-missing-values.md) 的位置缺失跳过诊断归类

## 背景与目标

Plot 当前对通道数据异常的处理存在三处割裂：

1. 标签通道遇到行级缺测或非法值（如非法枚举绑定到 `label.placement` 或负值绑定到 `label.font.size`）时直接抛出错误，中断整图绘制；
2. 节点与路径的普通直绑视觉通道遇到非法值时静默跳过，既不报错也不给出诊断，且因同目标固定属性在解析阶段已被预先剔除，跳过后无法回退到作者声明的 `properties`；
3. 位置与端点通道遇到缺测或不可映射值时跳过该数据项，但没有统一的可观测警告通道，调用方无法按需监控数据质量或屏蔽已知噪音。

现实业务数据经常包含局部缺测或脏值，单行数据不准确不应打崩整张图；而作者写下的静态声明错误（包括 `properties` 非法值、结构错误或字段名拼错）则必须在边界明确失败。本决策旨在统一三类宿主的错误处理与回退语义，并建立可配置的聚合告警契约。

## 决策：静态声明报错、行级数据告警并回退

以**作者声明**与**运行时数据行值**作为错误与告警的唯一分界，统一覆盖节点、路径、标签、位置与自定义通道：

1. **静态声明与配置错误继续 fail-fast（抛出错误）**：
   - `properties` 中的非法固定值、非法结构与静态约束冲突（如固定标签同时声明 `placement: 'inside'` 与 `pin: true`）；
   - IR schema 违规、未注册通道、宿主不支持的通道、未知比例尺、显式比例尺配置错误（如输出范围不满足目标契约）；
   - 显式位置常量（`{ value }`）或范围边界（`{ edge }`）无法映射、以及目标锚点引用失败；
   - `encodings` 引用的字段在当前有效数据作用域中根本不存在（在非空数据集下，既未声明于 `data.model`、未由前置变换产出、未由 `resolveField` 或字段格式提供，也不存在于任何数据行路径中）。

2. **视觉与标签通道的行级异常：告警 + 回退到固定属性级联**：
   - 绑定字段已存在，但在具体数据行出现缺测（`null` / `undefined`）、类型或值域不合法（如非法枚举绑定到 `label.placement`、数值通道出现负值或非有限值、scale 输出超出目标契约），或与宿主固定配置组合触发约束冲突（如 `properties.label.pin: true` 遇上某行编码出的 `placement: 'inside'`）时，不中断编译；
   - 该行跳过对该目标的编码覆盖，自然回退到同一目标的 `properties` → theme → 宿主／Core 默认值（包括 `point` 的 `size` 与 `domainPadding` 有效半径、`label[i].text` 与 `point.text` 的固定内容回退；若 `label[i]` 同时无固定 `text` 且编码 `text` 缺测，则省略该标签且不报样式告警）；
   - 丝带路径（`kind: 'ribbon'`）的宽度通道异常时，优先回退到 `properties.ribbon.width`（含 `fixed` / `taper`）；若未配置固定宽度且代表行无有效宽度，则记录告警并跳过该丝带段，不产出非法 Core IR；
   - 顶点路径（vertex `PathMark`）的段／系列级外观与标签通道按代表行（`rows[0]`）求值并计入告警；`series` 与 `color` 并存时忽略缺测颜色值做系列恒定校验，两个不同非空颜色值仍报配置错误；
   - 正常合法行仍由 `encoding` 覆盖 `properties`，不改变同层 `encoding` 优先于 `properties` 的生效顺序；
   - 比例尺定义域推导、默认映射与图例生成仍只依据有效 `encoding`，不因保留 `properties` 作异常行回退层而改变域推导或产生多余图例。

3. **位置与端点通道的行级异常：视为该数据不存在并跳过**：
   - `position`、`interval.bounds.*.from/to`、`path.from/to` 等位置输入没有 `properties` 回退语义；
   - 字段值在某行缺测或不可映射为有限坐标时，认为该数据不存在并跳过该数据项（顶点路径沿用既有缺值分段与 `connectNulls` 规则，完整端点沿用 [030](./030-path-endpoint-missing-values.md) 的跳过连接规则），并按统一警告体系归类为独立可配置告警类型。

4. **按原因分类的聚合告警与白名单启用配置**：
   - 告警以运行时编译选项 `warnings` 控制，采用单个 `enum[]` 启用白名单，同时覆盖“忽略默认告警”和“按需开启默认静默告警”；未启用的告警类型在解析与下沉过程中直接忽略，不产出告警对象、不触发回调；
   - 同一图元、同一通道（含标签索引）和同一告警类型在多行重复触发时，聚合成一条带总次数和少量样本行索引的告警，避免大数据集下刷屏。

理由：

1. 将“配置错”与“数据脏”清晰切分，兼顾开发／AI 场景的早发现与生产报表的容错可用性。
2. 保留 `properties` 作为异常行回退基线，符合“静态默认 + 数据驱动覆盖”的直觉，且无需引入平行 `fallback` schema 字段。
3. 使用单个启用白名单 `warnings?: ReadonlyArray<PlotWarningCode>` 替代黑名单，可以无歧义地表达“默认开启部分类型、默认关闭部分类型，调用方可自由增减或置空”。
4. 告警过滤属于运行环境策略（开发／测试／生产可对同一份 IR 采用不同策略），留在运行时选项而不写入可持久化 `IRPlot`。

## 基础数据结构与公开契约

新增警告类型常量、告警结构，并扩展 `@retikz/plot` 的运行时下沉选项与结果类型；不修改 `IRPlot` 可持久化 schema。

```ts
/** Plot 运行时数据异常告警类型 */
export const PlotWarningCode = {
  /** 已存在字段在部分数据行取值为 null 或 undefined */
  MissingChannelValue: 'missing-channel-value',
  /** 数据行值或经比例尺映射后的值不满足通道目标值域契约 */
  InvalidChannelValue: 'invalid-channel-value',
  /** 数据行通道值与固定宿主配置组合触发宿主约束冲突 */
  ChannelHostConstraint: 'channel-host-constraint',
  /** 位置或端点字段值在部分数据行缺测或不可映射，对应数据项按不存在跳过 */
  SkippedPositionDatum: 'skipped-position-datum',
} as const;

export type PlotWarningCode = (typeof PlotWarningCode)[keyof typeof PlotWarningCode];

/** 默认启用的告警类型；宿主约束冲突与位置缺测跳过默认静默，可按需加入白名单启用 */
export const DEFAULT_PLOT_WARNINGS: ReadonlyArray<PlotWarningCode> = [
  PlotWarningCode.MissingChannelValue,
  PlotWarningCode.InvalidChannelValue,
];

/** 按图元、通道与告警类型聚合后的结构化诊断条目（可 JSON 序列化） */
export type PlotWarning = {
  /** 告警类型编码 */
  code: PlotWarningCode;
  /** 所属图元在 Plot marks 中的声明索引 */
  markIndex: number;
  /** 图元显式 id（若已声明） */
  markId?: string;
  /** 图元类型名称 */
  markType: string;
  /** 触发告警的目标通道名（标签通道为 `label.<target>`） */
  channel: string;
  /** 多标签或单标签的索引（仅标签通道提供） */
  labelIndex?: number;
  /** 关联的数据字段名（若可确定） */
  field?: string;
  /** 命中该告警的总行数 */
  count: number;
  /** 命中的前若干行在当前图元按分面顺序展平后的 0-based 行索引（升序去重，上限 5 条） */
  sampleRowIndices: ReadonlyArray<number>;
  /** 面向开发者与 AI 的可读摘要 */
  message: string;
};
```

对既有公开契约的变更（均归属 `@retikz/plot`）：

- **`PlotsLoweringOptions`** 新增两个可选运行时字段：
  - `warnings?: ReadonlyArray<PlotWarningCode>`：启用的警告类型白名单；省略时等价于 `DEFAULT_PLOT_WARNINGS`；传 `[]` 表示忽略全部告警。
  - `onWarning?: (warning: PlotWarning) => void`：单次下沉完成时接收每条已启用聚合告警的回调；未提供时不输出到控制台。
- **`PlotDataArtifactLowerResult`** 新增只读字段：
  - `warnings: ReadonlyArray<PlotWarning>`：本次下沉中已启用的聚合告警列表；无异常或全部忽略时为空数组。
- **自定义通道契约**：自定义 `Node` / `Path` / `Label` 通道与内置通道共享同一诊断收集、聚合与回退路径；宿主校验与字段存在性检查不区分内置与自定义。
- **Core Composite 诊断桥接**：经 `createPlotCompositeDefinitions` 参与 Core 组合编译时，仅对最终被接受的布局在输出阶段将每条已启用聚合 `PlotWarning` 同步通过 Core `CompositeContext.warn(warning.code, warning.message, subPath)` 上报，并在同一提交点触发一次 `options.onWarning`（被丢弃的试算布局不触发告警）；直接调用独立下沉时由 `lowerPlotWithDataArtifact` 直接返回 `warnings` 并触发 `onWarning`。

## 行为、失败语义与兼容性

- **默认行为**：
  - 未传 `warnings` 时，默认开启 `missing-channel-value` 与 `invalid-channel-value`；`channel-host-constraint` 与 `skipped-position-datum` 默认关闭。
  - 视觉与标签通道（含内置与自定义）在某行触发上述三类视觉告警时，均跳过该行覆盖并回退到 `properties` → theme → 宿主／Core 默认值；该回退行为**不依赖**对应告警类型是否开启（关闭告警只抑制诊断输出，不改变回退语义）。
  - 位置与端点通道在某行缺测或不可映射时，按该数据不存在跳过该数据项；同样无论是否开启 `skipped-position-datum`，跳过行为保持一致。
  - 同一 `(markIndex, channel, labelIndex, code)` 的多行异常聚合为 1 条 `PlotWarning`，按确定性遍历顺序输出；`sampleRowIndices` 保留前若干个升序行号（最多 5 条）。
  - 空数据集（`rows.length === 0`）不产生行级告警；有标签样式编码但某行因内容缺测而未生成标签时，不触发该行样式告警。

- **失败与诊断**：
  - 所有静态声明与配置错误继续抛出 `RetikzPlotError`，不受 `warnings` 白名单影响，不能通过 `warnings: []` 屏蔽。
  - `invalid: 'error'` 与 `validateData` 保持既有前置全量／抽样校验语义；当 `invalid: 'error'` 在前置阶段即拒绝缺测或非法值时，不会进入后续行级告警回退。
  - `onWarning` 回调自身抛出异常时，直接下沉路径原样透传，Core 组合编译路径遵循 Core 复合回调异常传播契约，均不静默吞掉；Plot 自身不向 `console.warn` 隐式打印（通过 `CompositeContext.warn` 桥接到 Core 时，未传 Core `onWarn` 的输出行为遵循 Core 既有诊断策略）。
  - 自定义通道回调内部抛出的非预期运行异常继续向上报错，不降级为数据告警；自定义标签通道投递失败时不污染固定属性底稿。
  - Chart 层按既有 recipe 继承规则展开到 Plot 时，保留同层 `properties` 供 Plot 在异常行回退，不新增独立 fallback 语法。

- **兼容性 / breaking**：
  - 修订 [ADR-020](./020-mark-encoding-properties.md) 与 [ADR-022](./022-label-encoding.md) 的下列行为条款：
    1. 标签通道的行级字段缺测、非法值与行级宿主约束冲突，由直接抛错调整为按启用配置发出 `PlotWarning` 并回退到 `properties` → theme → 默认值；
    2. 节点与路径视觉通道不再预先丢弃同目标 `properties`，异常行由静默无诊断跳过调整为按启用配置发出 `PlotWarning` 并回退到 `properties` → theme → 默认值；
    3. 非位置视觉／标签编码引用完全不存在的字段（非空数据集且无字段模型／解析器声明）由部分通道静默跳过收紧为抛出 `RetikzPlotError`。
  - 不保留旧行为开关或兼容双轨。

- **React / Vanilla 等价性**：
  - `@retikz/plot-vanilla` 的 `PlotRenderOptions`、`PlotRenderLineageOptions` 与 embedded `lowerOptions` 继承 `PlotsLoweringOptions`，直接支持 `warnings` 与 `onWarning`；`renderPlot` 既有返回值形态不变。
  - `@retikz/plot-react` 的 `<Plot>`（含 standalone 与 embedded）继承 `PlotsLoweringOptions`，透传同一 `warnings` 与 `onWarning` 契约，不改变组件结构或引入 React 私有告警规则。
  - `@retikz/chart` 及其 React / Vanilla adapter 通过既有 Plot 下沉选项透传 `warnings` 与 `onWarning`，不另建独立告警体系。
