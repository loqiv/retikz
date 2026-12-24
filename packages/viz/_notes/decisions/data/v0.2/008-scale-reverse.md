---
description: 在通用标量映射契约顶层引入 reverse 选项，统一反转 15 种内置与自定义比例尺的输出映射方向并保持输入域与分档边界语义不变
keywords: reverse、ScaleOperationSchema、ScaleResolveContext、ScaleResolution、比例尺反转、direction、rebuild
---

# ADR-008：通用标量映射方向反转契约

- 状态：Accepted
- 决策日期：2026-12-21
- 关联：[roadmap](../../../roadmaps/data/v0.2.md) · [006](./006-scale-mapping.md) · [Plot 032](../../plot/v0.2/032-scale-reverse.md) · [Data 能力完备设计](../../../architecture/data-capability-complete.md)

## 背景与目标

[ADR-006](./006-scale-mapping.md) 将通用标量映射确立为 `@retikz/data` 的宿主无关契约，覆盖连续数值、时间、分类定位、离散、分档与渐变等 15 种内置比例尺及自定义 `ScaleDefinition`。但当前契约缺乏与具体比例尺类型无关的方向反转机制：

1. 自动推域时（未显式提供 `domain`），作者无法通过倒写 `domain` 反转轴向、色带或视觉通道方向。
2. 渐变（`sequential`、`diverging`）与分档（`threshold`、`quantize`、`quantile`）要求输入域或断点严格递增，无法通过倒序 `domain` 实现反方向映射；使用命名 `scheme` 插值器时也无法倒写 `range` 数组。
3. 若由各宿主（Plot、Table 等）各自按比例尺类型拼接特例反转逻辑，会导致内置与自定义比例尺语义分裂，且违背 Data 拥有纯数学映射契约的边界。

本决策在 `@retikz/data` 的通用映射契约顶层引入统一的 `reverse` 能力，覆盖全部内置与自定义比例尺。

## 决策：在 `ScaleOperationSchema` 顶层定义 `reverse`，统一反转输出映射方向并保持输入域不变

在 `ScaleOperationSchema` 与 `ScaleResolveContext` 新增顶层可选布尔字段 `reverse`（缺省为 `false`）。`reverse: true` 语义定义为**反转比例尺的输出映射方向（输出 `range` 或渐变插值参数），而不反转逻辑输入域 `domain` 或分档阈值 `thresholds`**。

`ScaleResolution.rebuild(options)` 保持纯数学字面替换语义：仅按调用方显式传入的 `domain`、`range`、`clamp` 重建独立映射，不在 `rebuild` 内部对新传入的 `range` 做隐式二次翻转。由宿主或消费方决定是否在重建阶段传递反转后的范围。

理由：

1. **全族语义一致且不破坏定义域前置约束**：`threshold` 断点与 `sequential` / `diverging` 域均要求严格递增，`log` / `sqrt` / `radial` 有严格正数或非负域约束；反转输出端可在全部 15 种比例尺上建立单一模型，同时保留 `diverging` 非对称中点 `[low, mid, high]` 的精确中值位置。
2. **统一内置与自定义契约**：将 `reverse` 放在公共声明与 `ScaleResolveContext` 顶层而非分散在各比例尺 `params` 下，确保自定义 `ScaleDefinition` 与内置定义经同一解析上下文获得反转意图。
3. **`rebuild` 无隐式副作用**：下游需要无方向归一化（如 `rebuild({ range: [0, 1], clamp: false })`）或直接写入已计算区间时，字面替换可避免双反转歧义。

## 基础数据结构与公开契约

### 1. 通用映射声明 `ScaleOperationSchema`（`@retikz/data`）

`ScaleOperationSchema` / `IRDataScaleOperation` 新增顶层可选字段（其余既有字段 `kind`、`domain`、`range`、`params` 保持不变）：

| 字段      | 变更 | 类型      | 必填 | 缺省语义                                               |
| --------- | ---- | --------- | ---- | ------------------------------------------------------ |
| `reverse` | 新增 | `boolean` | 可选 | 省略或 `false` 时保持原输出方向；`true` 时反转输出方向 |

```ts
const operation: IRDataScaleOperation = {
  kind: 'linear',
  domain: [0, 100],
  range: [0, 400],
  reverse: true,
};
```

### 2. 映射解析上下文 `ScaleResolveContext`（`@retikz/data`）

`ScaleResolveContext` 新增可选字段（其余既有字段 `values`、`domain`、`range`、`defaultRange`、`interpolators` 保持不变）：

| 字段      | 变更 | 类型      | 必填 | 缺省语义                                                      |
| --------- | ---- | --------- | ---- | ------------------------------------------------------------- |
| `reverse` | 新增 | `boolean` | 可选 | `resolveScale` 将 `operation.reverse ?? context.reverse` 传入 |

`ScaleResolution` 与 `ScaleRebuildOptions` 接口签名不变。

## 行为、失败语义与兼容性

### 各比例尺族 `reverse: true` 数学语义

| 比例尺族      | 涵盖类型                                                   | `reverse: true` 映射规则                                                                                                                                  | 产出属性不变量                                                                                       |
| ------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 连续数值/时间 | `linear`、`log`、`pow`、`sqrt`、`symlog`、`radial`、`time` | 反转有效二元 `range`（`[r0, r1] -> [r1, r0]`），含 `linear` 的 `interpolation: 'color'` 模式                                                              | `domain` 保持原序；`range` 返回反转后的有效二元组；`ticks`、`nice`、`clamp`、`invert` 保持精确逆关系 |
| 分类定位      | `band`、`point`                                            | 反转有效二元 `range`（`[r0, r1] -> [r1, r0]`），类别顺序沿输出轴镜像排列                                                                                  | `domain` 保持原类别序；`range` 返回反转后的 `[r1, r0]`；`bandwidth` 与 `step` 保持非负幅值（`>= 0`） |
| 连续渐变      | `sequential`、`diverging`                                  | 显式 `range` 时反转输出颜色序列（2 元或 3 元）；使用命名 `scheme` 插值器时以 `1 - t` 采样，其中 `t ∈ [0, 1]` 为原递增分位（`diverging` 中点仍对应 `0.5`） | `domain` 保持严格递增；`range` 返回反转后的端点颜色序列                                              |
| 分档          | `quantize`、`quantile`、`threshold`                        | 反转有效输出 `range` 数组                                                                                                                                 | `thresholds` 保持严格递增；`range` 返回反转后的分档输出数组，低档映射原末位输出、高档映射原首位输出  |
| 离散映射      | `ordinal`                                                  | 先按 `rangeIndex`（`step`、`offset`）派生索引序列，再将完整有效输出序列反转后用于类别映射                                                                 | `domain` 保持原类别序；`range` 返回反转后的有效输出序列；`unknown: 'extend'` 扩展行为保持稳定        |
| 自定义比例尺  | 通过 `defineScale` 注册的 `ScaleDefinition`                | 由 `context.reverse === true` 接收反转意图并自行实现反转输出语义                                                                                          | 未消费 `context.reverse` 时保持原行为，不由框架对未知自定义算法盲目改写输入或输出                    |

### 组合与边界行为

- **默认行为**：省略 `reverse` 或设为 `false` 时，所有比例尺结果与既有行为完全一致。
- **与显式倒序范围叠加**：当输入显式提供倒序 `range`（如 `[400, 0]`）同时声明 `reverse: true` 时，按再次反转（异或）语义处理，最终有效 `range` 为 `[0, 400]`；与显式倒序连续 `domain`（如 `[100, 0]`）叠加同理，仅反转输出 `range`，两者自然叠加不报错。
- **与 `band` / `point` 的 `align` 交互**：反转后的有效输出范围 `[r1, r0]` 直接进入对应布局计算，`align` 保持与既有倒序 `range` 一致的规范区间语义（`align: 0` 贴靠 `Math.min(r0, r1)`、`align: 1` 贴靠 `Math.max(r0, r1)`），`bandwidth` 与 `step` 始终非负，方向由 `range` 首尾大小关系决定。
- **`resolveScale` 优先级**：`operation.reverse` 显式提供时优先于 `context.reverse`；二者均省略时为 `false`。
- **`rebuild` 行为**：`ScaleResolution.rebuild({ range })` 直接以调用方提供的字面 `range` 重建独立映射，不隐式翻转。
- **失败与诊断**：`reverse` 非布尔值时由 `ScaleOperationSchema` 在输入边界拒绝并抛出 `RetikzDataError`；各比例尺原有定义域、断点、范围长度与缺失插值器校验规则不变。
- **兼容性 / breaking**：纯增量可选字段，无破坏性变更；`IRDataScaleOperation` 保持 100% JSON 可序列化。
- **React / Vanilla 等价性**：本包为纯数据层，无框架 authoring 表面；上层宿主与适配器等价性由 [Plot ADR-032](../../plot/v0.2/032-scale-reverse.md) 约束。
