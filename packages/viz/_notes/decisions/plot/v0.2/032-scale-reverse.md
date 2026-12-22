---
description: 在 Plot 比例尺契约中透传 reverse 方向反转，统一规范坐标布局范围、点自动留白、极坐标区间几何、笛卡尔轴线方向与图例同源行为
keywords: reverse、IRPlotScale、PositionScale、IntervalMark、Cartesian2D、Cartesian1D、Polar2D、InputPlotScale、PlotScale
---

# ADR-032：Plot 比例尺方向反转与下游消费契约

- 状态：Accepted
- 决策日期：2026-12-21
- 关联：[roadmap](../../../roadmaps/plot/v0.2.md) · [029](./029-scale-mapping-contract.md) · [031](./031-cartesian-1d-direction-and-axis-text-orientation.md) · [Data 008](../../data/v0.2/008-scale-reverse.md) · [Plot 可视化完备设计](../../../architecture/plot-visualization-complete.md)

## 背景与目标

排名图（y 轴自上而下）、深度/地质剖面图（y 轴 0 在顶部向下递增）、对称条形图 / 人口金字塔（左半图 x 轴自右向左）、极坐标径向内缩（0 在外圈向圆心增长）以及反序色带 / 大小 / 透明度映射，均需要在不篡改原始数据语义的前提下反转比例尺输出方向。

在 [Data ADR-008](../../data/v0.2/008-scale-reverse.md) 将 `reverse` 确立为通用数学映射契约后，`@retikz/plot` 需要完成宿主透传并确立一系列仅存在于可视化层的下游契约：

1. 坐标系在布局迭代期间会反复通过 `PositionScale.setRange` 将临时范围收敛到最终绘图区；同时组合布局（`scaffold` / `track`）与 `placement` 边界约束会通过 `roleRangeOverrides` 施加范围覆盖，二者必须避免丢失反转或重复双翻。
2. 笛卡尔坐标轴主线方向（`line.arrow.positive/negative`、`ticks.endpoint` 避让、`title.placement: 'atStart' | 'atEnd'` 与 `title.orientation: 'axis'`）在反转轴上需要与 `Cartesian1D` 及显式 `extent: { from, to }` 保持统一语义，且不导致文字倒置。
3. `PointMark` 方向性自动留白、`Cartesian1D` 初始端标签预留、`Polar2D` 径向反转下的 `IntervalMark` 单元几何（含 `polar` 与 `chord` 模式）、`band` / `point` 的非负步长契约，以及所有通道图例（色带、分箱、离散、大小、透明度、形状）必须与反转后的比例尺保持端到端一致。

## 决策：全比例尺透传 `reverse`，`PositionScale.setRange` 消费逻辑范围并统一轴线与几何反转语义

1. **统一透传**：Plot 全部 15 种内置比例尺 Schema 与 `CustomScaleSchema` 均新增顶层可选布尔字段 `reverse`，直通 `@retikz/data` 的 `IRDataScaleOperation.reverse`；不在 Plot 内复制数学反转算法。
2. **逻辑范围与有效范围分离**：
   - `PositionScale.setRange(range)` 与 `CoordinateResolveContext.roleRangeOverrides` 统一约定接收**逻辑（未反转）坐标范围**；`PositionScale` 在调用 `@retikz/data` 的字面 `rebuild({ range })` 前根据自身 `reverse` 决定是否翻转，保证内置与自定义 `CoordinateDefinition` 在布局收敛时均无感保持反转状态。
   - `PositionScale.range()` 始终返回**实际生效（已应用 `reverse`）的输出范围** `[start, end]`；组合与约束层在跨视图传递共享范围覆盖时保持逻辑范围语义，使 `sharedRoles` 不双翻、而独立轨道（`track.band.role`）可独立声明 `reverse`。
3. **轴线方向跟随数据递增方向**：`Cartesian2D` 坐标轴在 `extent: 'plotArea'` 下与 `extent: { from, to }`、`Cartesian1D` 保持一致，主线起点到终点遵循 `scale.range()`（数据低端 → 数据高端），使 `arrow.positive`、`arrow.negative`、`ticks.endpoint` 避让与 `title.placement` 在反转轴上具有统一的数据方向含义；同时保证 `Cartesian2D` 反转 X 轴上 `title.orientation: 'axis'` 保持正立可读，不旋转至 180° 倒置。
4. **消费端不变量齐备**：修正 `PointMark` 自动留白方向判断、`Cartesian1D` 初始端标签预留以及 `Polar2D` `chord` 模式单元几何的径向区间归一化；保持 `band` / `point` 的 `bandwidth >= 0`、`step >= 0` 非负契约。

理由：

1. **对自定义坐标系透明**：如果要求每个坐标系在 `setRange` 前自行读取 `scaleDef.reverse`，自定义 `CoordinateDefinition` 极易遗漏；由 `PositionScale.setRange` 统一吸收逻辑范围，使所有坐标系自动获得反转能力。
2. **消除轴线方向分裂**：深度图（y 轴向下递增）开启 `arrow.positive: true` 应指向下方、`title.placement: 'atEnd'` 应位于底部；使 `Cartesian2D` 与 `Cartesian1D`、`extent: { from, to }` 遵守同一条“数据低端 → 数据高端”规则。
3. **单一真源与最小接口面**：无需向 `PositionScale` 增设额外方法，也不在 Plot 重写 Data 的数学映射，完整延续 [ADR-029](./029-scale-mapping-contract.md) 的分层边界。

## 基础数据结构与公开契约

### 1. Plot 比例尺 Schema（`@retikz/plot`）

全部 15 个内置比例尺 Schema（`LinearScaleSchema`、`LogScaleSchema`、`PowScaleSchema`、`SqrtScaleSchema`、`SymlogScaleSchema`、`RadialScaleSchema`、`TimeScaleSchema`、`BandScaleSchema`、`PointScaleSchema`、`OrdinalScaleSchema`、`SequentialScaleSchema`、`DivergingScaleSchema`、`QuantizeScaleSchema`、`QuantileScaleSchema`、`ThresholdScaleSchema`）及 `CustomScaleSchema` 的公共基座新增字段（其余既有字段保持不变）：

| 字段      | 变更 | 类型      | 必填 | 缺省语义                                           |
| --------- | ---- | --------- | ---- | -------------------------------------------------- |
| `reverse` | 新增 | `boolean` | 可选 | 省略或 `false` 时保持原方向；`true` 时反转输出方向 |

```ts
// 最小 IR 示例：深度图反转 y 轴 + 反转顺序色带
const scales: Array<IRPlotScale> = [
  { type: 'linear', name: 'depth', reverse: true },
  { type: 'sequential', name: 'tempColor', scheme: 'viridis', reverse: true },
];
```

### 2. 位置比例尺与坐标解析范围约定（`@retikz/plot`）

`PositionScale` 与 `CoordinateResolveContext` 类型签名不变，明确范围方向语义如下：

| 契约成员                                      | 语义约束                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `PositionScale.setRange(range)`               | 接收坐标系逻辑范围 `[start, end]`；若比例尺启用 `reverse: true`，内部将其翻转为 `[end, start]` |
| `PositionScale.range()`                       | 返回实际生效输出范围 `[effectiveStart, effectiveEnd]`                                          |
| `PositionScale.bandwidth` / `.step`           | 始终为非负幅值（`>= 0`）；方向由 `range()` 首尾大小关系决定                                    |
| `CoordinateResolveContext.roleRangeOverrides` | 传递逻辑（未应用目标比例尺 `reverse` 前的）角色范围覆盖                                        |

### 3. Vanilla 与 React 作者输入（`@retikz/plot-vanilla`、`@retikz/plot-react`）

`@retikz/plot-vanilla` 的 `InputPlotScale` 公共基座 `InputScaleBase` 新增字段（`@retikz/plot-react` 的 `<PlotScale>` 直接继承 `InputPlotScale`，自动获得相同属性）：

| 字段      | 变更 | 类型      | 必填 | 缺省语义                                               |
| --------- | ---- | --------- | ---- | ------------------------------------------------------ |
| `reverse` | 新增 | `boolean` | 可选 | 省略或 `false` 时不反转；`true` 时透传至目标 IR 比例尺 |

```tsx
<PlotScale dimension="y" type="linear" reverse />
```

## 行为、失败语义与兼容性

### 坐标系、留白与图元行为

- **Cartesian2D**：
  - `x` 反转（如对称条形图）：默认逻辑范围 `[left, right]` 生效为 `[right, left]`，数值或类别自右向左排列。
  - `y` 反转（如排名图、深度图）：默认逻辑范围 `[bottom, top]` 生效为 `[top, bottom]`，数值或类别自上而下排列。
  - 若连续位置比例尺显式声明 `range` 且同时声明 `reverse: true`，遵循 Data 008 的再次反转（异或）语义，且坐标系布局不覆盖显式连续 `range`。
- **Cartesian1D**：沿 `direction` 的默认逻辑范围 `[0, 2 * halfLength]` 在 `reverse: true` 时生效为 `[2 * halfLength, 0]`；初始端标签预留按实际首尾映射端分配左右/上下半宽半高。
- **Polar2D / Polar1D**：
  - 角向（`x`）反转：逻辑范围 `[startAngle, endAngle]` 生效为 `[endAngle, startAngle]`，逆向旋转排布。
  - 径向（`y`）反转：逻辑范围 `[innerRadius, outerRadius]` 生效为 `[outerRadius, innerRadius]`，数据低端在外圆、高端在内圆（圆心方向）。
  - `Polar2D` 帧上的 `innerRadius` / `outerRadius` 仍保持非负物理内外半径（`Math.min` / `Math.max`），`projectCell` 在 `polar`（`sector`）与 `chord`（`contour`）两种模式下均归一化径向区间 `[Math.min(r0, r1), Math.max(r0, r1)]`，且 `sector` 同步归一化角向起止 `[Math.min(a0, a1), Math.max(a0, a1)]` 后构造几何，避免反转时中心坍缩或绘制补角扇区；极坐标闭合路径采样方向跟随 `primary.range()` 有效角向方向。
- **`domainPadding` 与 `PointMark` 自动留白**：
  - `domainPadding.lower` / `upper` 始终作用于输入域的低端 / 高端；
  - `PointMark` 的方向性 `clearance: { top, bottom, left, right }` 结合坐标轴默认方向与 `reverse` 后的实际递增方向映射到 `{ lower, upper }`，确保反转轴上四边净空不颠倒；
  - `mark` 模式 `domainPadding` 经 `createDomainPaddingScale` 在无方向 `[0, 1]` 参数空间求解，最终应用到反转后的有效范围，不发生双翻。
- **`IntervalMark` 与 `PathMark`**：
  - `IntervalMark` 的 `span` 边界由 `scale.coordinate(baseline ?? 0)` 与 `scale.coordinate(value)` 构成：Y 反转时从顶部基线向下生长，X 反转时从右侧基线向左生长，极坐标径向反转时从外圆基线向圆心生长；`band` 边界以 `center ± bandwidth / 2` 对称展开，多系列分组子带保持确定顺序。
  - `PathMark` 的 `baseline` / `stack` 闭合同理跟随反转后的基准坐标。
- **离散位置调整（`jitter`）与极坐标直弦（`chord`）**：因 `band` / `point` 的 `step` 维持非负幅值，`jitter` 的自动角色推导与 `ratio` 跨度计算、以及 `polar2D` 离散直弦骨架均保持正常工作。

### 坐标轴与图例行为

- **Cartesian2D 坐标轴**：
  - `extent: 'plotArea'` 的轴主线起点为 `scale.range()[0]` 对应绘图区端点、终点为 `scale.range()[1]` 对应绘图区端点（与 `extent: { from, to }`、`Cartesian1D` 一致）。
  - `line.arrow.negative` 位于数据低端、`line.arrow.positive` 位于数据高端；`ticks.endpoint` 箭头避让按主线实际首尾端点计算。
  - `title.placement`（`'atStart'` 到 `'atEnd'` / `0..1`）、`title.anchor`（`'start' | 'end'`）与 `title.shift.along` 均沿主线方向（数据低端 → 数据高端）生效。
  - `title.orientation: 'axis'` 与 `tickLabels.orientation: 'axis'` 在反转水平轴（切向 `(-1, 0)`）上规范为正立 `0°`，避免文字倒置 180°；形状刻度 `orientation: 'axis'` 跟随实际轴切向；`title.orientation: 'horizontal' | 'vertical' | 'auto'` 及显式 `title.rotate` 行为不变。
- **Cartesian1D / Polar2D 坐标轴**：`Cartesian1D` 的 `title.anchor` 与 `title.shift.along` 跟随 `axisRange` 数据递增方向（文字旋转仍基于 `frame.angle` 保持正立）；`Polar2D` 角向与径向轴标题 `placement` 与沿轴切向遵循各自 `scale.range()` 方向。
- **视觉通道与图例**：
  - 颜色（`sequential`、`diverging`、`quantize`、`quantile`、`threshold`、`ordinal`）及数值/符号通道（`size`、`opacity`、`strokeWidth`、`shape` 等）经 `@retikz/data` 统一反转。
  - 连续色带图例（`ramp`）保持刻度值递增、颜色从反转后低端色过渡到高端色；分箱图例保持区间标签递增、色块取反转后的各档输出；离散与数值/符号图例与实绘完全同源。

### 失败、兼容性与适配等价性

- **默认行为**：省略 `reverse` 或设为 `false` 时，所有既有布局、几何、坐标轴与图例输出保持完全不变。
- **失败与诊断**：`reverse` 非布尔值时在 Plot IR Schema 校验阶段直接拒绝并抛出 `RetikzPlotError`；自定义 `ScaleDefinition` 经 `CustomScaleSchema` 同样接收 `reverse`，是否生效由其自身 `resolve` 实现决定。
- **兼容性 / breaking**：新增可选 `reverse` 字段为纯增量扩展，无破坏性 API 变更。对于既有使用显式倒序 `range` 的 `Cartesian2D` 坐标轴，`extent: 'plotArea'` 轴主线方向将统一遵循 `scale.range()`。
- **React / Vanilla 等价性**：`@retikz/plot-vanilla` 的 `InputPlotScale`（含 `normalizePlot` 与 `Chart` `plotExtension`）与 `@retikz/plot-react` 的 `<PlotScale>` 表达同一 `reverse?: boolean` 契约并产出完全一致的 `IRPlotScale`；非位置颜色/视觉比例尺在两种宿主中均通过统一 `scales` 数组声明并共享同一 `IRPlotScale` 契约。
