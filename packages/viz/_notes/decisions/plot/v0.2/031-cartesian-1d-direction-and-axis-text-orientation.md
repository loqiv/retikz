---
description: 一维笛卡尔坐标改用角度与横纵关键字联合表达任意方向，居中内接布局并补齐坐标轴刻度标签与标题的显式方向契约
keywords: Cartesian1D、direction、Cartesian1DDirection、Cartesian1DCoordinateFrame、AxisTickLabelOrientation、AxisTitleOrientation、cartesian1D
---

# ADR-031：一维笛卡尔坐标方向与坐标轴文本方向契约

- 状态：Accepted
- 决策日期：2026-12-21
- 关联：[roadmap](../../../roadmaps/plot/v0.2.md) · [坐标投影](../settled/coordinate-projection.md) · [坐标轴与刻度](../settled/guide-axes.md) · [坐标局部方向](./017-coordinate-relative-orientation.md) · [Plot 可视化完备设计](../../../architecture/plot-visualization-complete.md)

## 背景与目标

`cartesian1D` 描述平面内的一条一维直线空间，但当前仅以 `orientation: 'horizontal' | 'vertical'` 表达两个轴对齐特例，且轴线被硬绑定到矩形底边或左边，导致：

1. 无法表达自上而下的竖直轴（如垂直时间轴）、反向水平轴或任意斜角一维标尺。
2. 一维直线坐标轴被迫复用二维直角坐标的 `top / right / bottom / left` 四边分支，并在坐标轴下沉上下文中残留专用的 `axisOrientation` 补丁字段。
3. 坐标轴旋转到任意角度后，刻度标签与轴标题需要明确区分“位置随轴线旋转”与“文字字形保持屏幕水平、屏幕垂直或沿轴切向”的语义：当前 `title.orientation` 缺少 `'vertical'`，`tickLabels` 仅支持显式 `rotate` 而缺少对称的 `orientation` 策略。

本决策将 `cartesian1D` 的方向泛化为统一的方向契约，消除横纵特判，并补齐坐标轴文本的显式方向表达。

## 决策：单字段 `direction` 统一一维直线方向，坐标轴文本通过对称 `orientation` 显式控制朝向

`cartesian1D` 以单个 `direction` 字段统一表达直线方向，接受 `'horizontal' | 'vertical'` 关键字或有限度数；角度沿用全仓极坐标与 Core 的屏幕坐标系约定（y 向下，`0°` 为 `+x` 水平向右，正角顺时针增大）。一维直线在可用布局矩形中居中并沿双向延伸至矩形边界，与 `polar1D` 的居中模型保持连续一致；刻度、标签与标题默认沿轴的连续右手法向放置，并可通过坐标系原生 `edge` 翻转到另一侧。

坐标轴刻度标签位置随旋转后的轴线与法向移动，文字字形默认保持屏幕水平，不随轴线倾角自动倾斜；同时在 `tickLabels` 新增 `orientation` 并在 `title.orientation` 补齐 `'vertical'`，允许作者在保持屏幕水平、屏幕垂直与沿轴切向之间显式选择，显式 `rotate` 继续作为最高优先级角度覆盖。

理由：

1. **单一事实源且兼顾可读性**：单字段 `enum | number` 联合遵循全仓既有契约风格（如 Core 标签 `rotate` 与 Plot 标题 `placement`），避免 `orientation` 与 `angle` 双字段冲突，且不与同属坐标联合体的极坐标 `angle` 比例尺绑定字段重名。
2. **全角度几何连续**：居中内接矩形与连续右手法向在 `0°`、`±90°` 及任意斜角间无跳变，`0°` 撑满宽度、`±90°` 撑满高度，且天然兼容既有 `CoordinateFrame` 的 `tangentAt` 与 `placementBoundary` 契约。
3. **可读性与显式控制分离**：刻度数值在竖直或斜向轴上仍以屏幕水平最易读，因此默认保持水平；显式横/纵/沿轴交由 `orientation` 表达，避免坐标系反向耦合文本排版方向。

## 基础数据结构与公开契约

### 1. 一维笛卡尔坐标系 Schema 与常量（`@retikz/plot`）

移除 `Cartesian1DOrientation` 常量与类型；新增方向关键字常量与方向联合类型：

```ts
export const Cartesian1DDirectionKeyword = {
  Horizontal: 'horizontal',
  Vertical: 'vertical',
} as const;

export type Cartesian1DDirectionKeyword = ValueOf<typeof Cartesian1DDirectionKeyword>;

export type Cartesian1DDirection = Cartesian1DDirectionKeyword | number;
```

`Cartesian1DSchema` 变更（未变字段 `type`、`x` 保持不变）：

| 字段          | 变更 | 类型                                           | 必填 | 缺省语义                                                  |
| ------------- | ---- | ---------------------------------------------- | ---- | --------------------------------------------------------- |
| `orientation` | 删除 | —                                              | —    | —                                                         |
| `direction`   | 新增 | `'horizontal' \| 'vertical' \| number`（有限） | 可选 | 省略时取 `'horizontal'`（`0°`）；`'vertical'` 等价 `-90°` |

角度与方向定义（屏幕 y 向下坐标系）：

- `0°`（`'horizontal'`）：沿 `+x`（左 → 右）；
- `90°`：沿 `+y`（上 → 下）；
- `180°`：沿 `-x`（右 → 左）；
- `-90°` / `270°`（`'vertical'`）：沿 `-y`（下 → 上）；
- 任意有限实数 `θ`：单位切向量 $\mathbf{t} = (\cos\theta, \sin\theta)$，默认右手法向 $\mathbf{n}_+ = (-\sin\theta, \cos\theta)$，反侧法向 $\mathbf{n}_- = (\sin\theta, -\cos\theta)$。

```ts
// 最小 IR 示例
const verticalAxis: IRPlotCartesian1DCoordinate = { type: 'cartesian1D', direction: 'vertical' };
const slantedAxis: IRPlotCartesian1DCoordinate = { type: 'cartesian1D', x: 'xs', direction: -30 };
```

### 2. 一维笛卡尔运行时坐标帧与 Guide 上下文（`@retikz/plot`）

`Cartesian1DCoordinateFrame` 移除关键字来源 `orientation` 与标量 `baseline`，改存解析后的角度与基线起点：

```ts
export type Cartesian1DCoordinateFrame = {
  type: typeof BuiltinPlotCoordinate.Cartesian1D;
  supportsPlotArea: false;
  roles: ReadonlyArray<DimensionRole>;
  /** 沿轴正向的屏幕方向角（度；0 = +x，顺时针增角） */
  angle: number;
  /** 映射参数 s = 0 对应的基线起点屏幕坐标 */
  origin: Position;
  primary: PositionScale;
  roleScales: Partial<Record<DimensionRole, PositionScale>>;
  project: (primaryValue: unknown, secondaryValue: unknown) => Position | null;
  projectRoles: (values: ReadonlyArray<unknown>) => Position | null;
  mapRoles: (values: ReadonlyArray<unknown>) => ReadonlyArray<number> | null;
  projectMappedRoles: (values: ReadonlyArray<number>) => Position | null;
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
  placementBoundary: NonNullable<CoordinateFrame['placementBoundary']>;
  tangentAt?: CoordinateFrame['tangentAt'];
};

export const createCartesian1DCoordinate: (
  scale: PositionScale,
  angle: number,
  origin: Position,
) => Cartesian1DCoordinateFrame;
```

`GuideContext` 变更（其余字段保持不变）：

| 字段              | 变更 | 类型                                                 | 说明                                                               |
| ----------------- | ---- | ---------------------------------------------------- | ------------------------------------------------------------------ |
| `axisOrientation` | 删除 | —                                                    | 移除一维轴横纵专用补丁                                             |
| `frame`           | 扩展 | `PolarCoordinateFrame \| Cartesian1DCoordinateFrame` | 一维笛卡尔轴直接传入 `Cartesian1DCoordinateFrame` 驱动任意角轴几何 |

### 3. 坐标轴文本方向契约（`@retikz/plot`）

扩展 `AxisTitleOrientation` 并新增对称的 `AxisTickLabelOrientation`：

```ts
export const AxisTitleOrientation = {
  Auto: 'auto',
  Horizontal: 'horizontal',
  Vertical: 'vertical',
  Axis: 'axis',
} as const;

export const AxisTickLabelOrientation = {
  Horizontal: 'horizontal',
  Vertical: 'vertical',
  Axis: 'axis',
} as const;

export type AxisTickLabelOrientation = ValueOf<typeof AxisTickLabelOrientation>;
```

`AxisTickLabelsSchema`、`AxisTitleSchema` 与对应 Plot 主题默认片段变更（未变字段保持不变）：

| 归属                                          | 字段          | 变更 | 类型                       | 必填 | 缺省语义                                                      |
| --------------------------------------------- | ------------- | ---- | -------------------------- | ---- | ------------------------------------------------------------- |
| `AxisTickLabelsSchema`                        | `orientation` | 新增 | `AxisTickLabelOrientation` | 可选 | 省略时默认屏幕水平（`0°`），并允许 `layout.rotate` 自动避让   |
| `AxisTitleSchema`                             | `orientation` | 扩展 | `AxisTitleOrientation`     | 可选 | 新增 `'vertical'`（`-90°`），其余取值与缺省 `'auto'` 不变     |
| `PlotAxisDefaultsSchema.tickLabels`（对象态） | `orientation` | 新增 | `AxisTickLabelOrientation` | 可选 | 主题级默认刻度标签方向；被局部 `orientation` 或 `rotate` 覆盖 |
| `PlotAxisDefaultsSchema.title`（对象态）      | `orientation` | 新增 | `AxisTitleOrientation`     | 可选 | 主题级默认轴标题方向；被局部 `orientation` 或 `rotate` 覆盖   |

方向关键字对应的文本旋转角：

- `'horizontal'`：`0°`（保持屏幕水平）；
- `'vertical'`：`-90°`（保持屏幕垂直、自下而上，与既有一维竖轴及刻度自动旋转 `-90°` 约定一致）；
- `'axis'`：沿当前位置轴切向量方向 `atan2(t_y, t_x)`（度）；在曲线轴或极坐标角向轴上按各刻度局部切向计算。

### 4. Authoring 适配契约（`@retikz/plot-vanilla`、`@retikz/plot-react`、`@retikz/chart`）

- `@retikz/plot-vanilla`：`InputPlotCoordinate` 的 `cartesian1D` 对象分支将 `orientation?: 'horizontal' | 'vertical'` 替换为 `direction?: Cartesian1DDirection`，原样透传进 `IRPlotCartesian1DCoordinate`；`InputPlotAxis` 自动复用扩展后的 `tickLabels` 与 `title` 类型。
- `@retikz/plot-react`：`<Plot coordinate={...}>` 与 `<Axis tickLabels={...} title={...} />` 复用 Vanilla / Plot 公开类型，与 Vanilla 及 JSON IR 表达完全等价。
- `@retikz/chart`：根 `coordinate` 继续委托 Plot 坐标 schema 与解析，自动获得同一 `cartesian1D.direction` 契约，不另建副本。

## 行为、失败语义与兼容性

- **一维布局与投影**：
  - `cartesian1D` 在扣除 `margin`、`legendReserve`、`layoutReserve` 与坐标轴文本溢出预留后的可用矩形中，以中心为中点沿 `±t` 内接延伸至矩形边界；可用半长为 $\min(W / (2|\cos\theta|), H / (2|\sin\theta|))$（轴对齐时分别退化为 $W / 2$ 与 $H / 2$），尺度默认映射到标量区间 `[0, L]`，`projectMappedRoles([s]) = origin + t * s`。
  - `tangentAt('x')` 与 `placementBoundary.unitNormal('x')` 均为单位方向向量 $\mathbf{t}$；`roleRangeOverrides.x` 仍覆盖映射标量区间。
  - `cartesian1D` 继续保持 `supportsPlotArea: false`，不绘制绘图区背景、边框或网格。
- **一维坐标轴放置与线端几何**：
  - `placement` 省略或 `{ kind: 'auto' }`：轴线位于居中内接线段，刻度、刻度标签与标题位于右手法向 $\mathbf{n}_+$ 一侧。
  - `placement: { kind: 'edge', edge: 'positive' | 'negative', offset? }`：`'positive'` 使用 $\mathbf{n}_+$，`'negative'` 使用 $\mathbf{n}_-$，并沿对应法向额外偏移 `offset`（默认 `0`）。
  - `line.extent` 与 `line.arrow` 在任意角度一维直线轴上均继续可用，沿轴线正负方向投影。
- **刻度标签与轴标题旋转优先级**：
  - 对 `tickLabels` 与 `title` 均遵循：`显式 rotate > 显式 orientation > 坐标系/布局默认`。
  - 局部显式声明 `orientation` 且未声明 `rotate` 时，清除从主题继承的 `rotate`，避免主题固定角度静默覆盖局部方向语义；反之局部显式 `rotate` 覆盖主题继承的 `orientation`。
  - 对 `tickLabels`，显式声明 `orientation` 时视为固定方向策略，禁用 `layout.rotate` 自动试探旋转；省略 `orientation` 且省略 `rotate` 时保持既有默认（水平基准 + 适用时的 `layout.rotate` 自动旋转）。
  - 所有坐标系（`cartesian2D`、`cartesian1D`、`polar2D`、`polar1D` 及自定义坐标轴）共享同一 `tickLabels.orientation` 与 `title.orientation` 解析语义。
- **失败与诊断**：
  - `direction` 为非有限数值（`NaN`、`±Infinity`）或非法字符串关键字时，在 Schema 入口校验阶段 fail-loud。
  - `cartesian1D` 坐标轴使用 `placement: { kind: 'side', ... }` 或 `placement: { kind: 'origin', ... }`，或 `placement: { kind: 'edge', edge }` 传入 `'positive' | 'negative'` 以外的边标识时，在 lowering 阶段明确报错并给出允许的放置方式。
  - 扣除留白与轴外延后可用矩形宽高非正时，延续既有布局错误诊断。
- **兼容性 / Breaking**：
  - 0.x 阶段破坏性调整，不保留向后兼容或双轨别名：
    - 移除 `Cartesian1DOrientation` 及 `Cartesian1DSchema.orientation`，改为 `Cartesian1DDirectionKeyword` / `Cartesian1DDirection` 与 `direction`。
    - `Cartesian1DCoordinateFrame` 的 `orientation` / `baseline` 及 `createCartesian1DCoordinate` 签名改为 `angle` / `origin`。
    - `GuideContext.axisOrientation` 移除并由 `frame` 承载。
    - `cartesian1D` 默认基线位置由“贴底边/贴左边”调整为“可用矩形居中”，`'vertical'`（`-90°`）默认刻度侧由左侧变为连续右手法向右侧（需左侧时使用 `placement: { kind: 'edge', edge: 'negative' }`）。
- **React / Vanilla 等价性**：
  - JSON IR、Vanilla 与 React 共享同一 `direction` 与 `orientation` 字段类型、默认值和错误边界；不引入 adapter 私有简写或独有语义。
