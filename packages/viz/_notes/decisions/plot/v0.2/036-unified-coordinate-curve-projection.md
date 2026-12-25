---
description: 废除封闭的 CoordinateCurve，以 Core PathCommand 统一坐标线段、折线、轴基线与网格线的一维曲线几何契约，并建立任意维度默认参数采样与曲线拟合兜底及坐标系闭式优化覆盖机制
keywords: PathCommand、CoordinateFrame、CoordinateGuideCapability、projectCoordinateSegment、projectCoordinatePolyline、projectCoordinateGridLine、sampleCurveCommands、AxisBaselineLayout、Plot、coordinate
---

# ADR-036：统一坐标曲线几何与默认采样拟合投影契约

- 状态：Accepted
- 决策日期：2026-12-25
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标角色与局部投影](../settled/coordinate-projection.md)
- 修订：[034](./034-coordinate-contract-decoupling.md) 中 `projectSegment` / `projectPolyline` 仅输出屏幕点列的曲线投影契约，以及 [035](./035-plot-lowering-contract-decoupling.md) 中封闭三态联合 `CoordinateCurve` 与无默认兜底的 `projectGridLine` 契约

## 背景与目标

Plot 已通过 [ADR-034](./034-coordinate-contract-decoupling.md) 在二维面投影（`IntervalMark` / `CellGeometry`）建立了“通用参数采样兜底 + 开放 Core 几何闭式覆盖”的统一架构，但在一维曲线投影（轴基线、网格线、连接线段与数据折线）上仍存在三处割裂与设计缺陷：

1. **`CoordinateCurve` 重复引入封闭几何枚举**：[ADR-035](./035-plot-lowering-contract-decoupling.md) 为轴基线与网格线引入的 `CoordinateCurve` 写死了 `'polyline' | 'circle' | 'arc'` 三态联合，实质上仅为内置笛卡尔与极坐标保留闭式特例，既无法表达椭圆弧、旋转椭圆弧、二/三次贝塞尔曲线等其他非线性坐标系的闭式几何，也与 `@retikz/core` 已有的纯二维几何原语 `PathCommand` 形成平行契约。
2. **四类一维曲线消费者各自为战且缺少统一默认兜底**：
   - 轴基线通用回退硬编码 40 点折线采样，未复用统一采样与曲线拟合能力，也未消费坐标系已注册的线段闭式优化；
   - 网格线完全缺少二维正交默认采样兜底，任意自定义二维坐标系即便已提供 `projectMappedRoles` 与 `roleScales`，显式开启 `grid: true` 仍直接报错；
   - `LinkMark` 在 `connection: 'coordinate'` 下强依赖坐标系显式实现 `projectSegment`，否则直接失败，无法像 `IntervalMark` 一样基于任意维度 `projectMappedRoles` 自动工作；
   - `PathMark` 的默认线性连接与阶梯连接仅能从 `projectPolyline` 获取离散点列，无法获得精确闭式圆弧/曲线，且未实现 `projectPolyline` 的非线性坐标系退化为直接连结投影顶点、脱离坐标几何。
3. **面、线两套投影能力不对称**：二维面投影已具备 `supportsCellProjection`、`canProjectCell`、`projectCoordinateCell` 与 `densifyCellContour`，而一维曲线投影缺少与之对称的统一入口、能力开关与采样拟合辅助能力。

本决策的目标是彻底废除封闭的 `CoordinateCurve`，直接复用 `@retikz/core` 的纯二维几何原语 `PathCommand` 作为全量一维曲线的统一载体；建立任意维度（`roles.length >= 1`）参数空间采样与平滑曲线拟合默认兜底，允许特定坐标系按需注册开放的闭式优化覆盖，并将 **Axis 基线、Grid 网格线、Link 坐标连线与 Path 坐标折线** 全部收口到同一套曲线投影底座。

## 决策：以 Core `PathCommand` 与“默认采样拟合兜底 + 开放闭式覆盖”统一全量坐标曲线投影

1. **废除 `CoordinateCurve`，统一复用 `@retikz/core` 的 `PathCommand` 作为曲线几何值原子**：
   - 从 `@retikz/plot` 契约与包根公开面移除 `CoordinateCurve`；所有跨层传递的一维坐标曲线几何统一表示为 `ReadonlyArray<PathCommand>`（`move | line | quad | cubic | arc | ellipseArc | close`）。
   - `PathCommand` 属于纯二维屏幕几何命令值原子，不携带 `IRScope`、`IRPath`、`IRStep`、样式、标签、锚点引用或溯源元数据，严格维持 [ADR-035](./035-plot-lowering-contract-decoupling.md) 确立的“上游仅产出纯领域几何、场景树与 `IRStep` 构造收口至下沉管线”的分层边界。
   - 下沉管线统一负责将任意合法 `ReadonlyArray<PathCommand>` 转换为 Core `IRStep[]`：仅当整条命令序列为独立闭合/整圈圆或轴对齐整椭圆（无后续连接绘制命令）时输出 `circlePath` / `ellipsePath`；与其他绘制命令相连或定向扫角的整圈弧保留解析 `arc` 步骤以保持起终点、方向与游标连续性；局部圆弧 / 轴对齐椭圆弧保留解析弧段；带旋转角的 `ellipseArc` 按每段扫角不大于 90° 的解析三次贝塞尔近似（归一化径向误差 `< 3e-4 × max(radiusX, radiusY)`）无损下沉，确保 `PathCommand` 全部分支端到端可用。

2. **建立与二维单元投影对称的任意维度曲线默认兜底 + 开放闭式覆盖体系**：
   - **默认参数采样与拟合兜底**：对任意维度（`roles.length >= 1`）且提供 `projectMappedRoles`、未显式设置 `supportsSegmentProjection: false` 的坐标帧，统一在映射角色空间对任意起止向量 `from → to` 沿参数 `t ∈ [0, 1]` 线性插值并经 `projectMappedRoles` 采样投影（默认内部采样数复用 `DEFAULT_CURVE_SAMPLES = 16`）：
     - 若采样点沿单调方向共线，自动折叠为精确单段直线 `[move, line]`；
     - 否则默认以 `@retikz/math` 的向心 Catmull-Rom（`α = 0.5`）拟合为连续 `C¹` 平滑三次贝塞尔 `cubic` 命令链（闭合环模式在首尾采用周期切向并追加 `close` 命令，避免接缝折角）。
   - **开放闭式优化覆盖**：任意内置或自定义坐标系均可按需覆写 `CoordinateFrame.projectSegment`、`CoordinateFrame.projectPolyline` 与 `CoordinateGuideCapability.projectGridLine`，直接返回任意合法 `ReadonlyArray<PathCommand>`（例如笛卡尔 O(1) 单段 `line`、极坐标 `polar` 模式等半径 O(1) 精确 `arc`、极坐标 `chord` 模式保尖角多边形折线、外部椭圆坐标精确 `ellipseArc`）。
   - **统一下沉与消费链路（四类场景全覆盖）**：
     - **Link（`connection !== 'straight'`）**：统一经 `canProjectSegment` / `projectCoordinateSegment` 投影；不再要求每个非线性坐标系手写 `projectSegment`，仅在坐标系显式关闭 `supportsSegmentProjection: false` 或缺少 `projectMappedRoles` 且未提供 `projectSegment` 时报错。
     - **Path（`curve: 'linear'` 及二维 `step` / `stepBefore` / `stepAfter`）**：当坐标帧提供 `mapRoles` 且满足 `canProjectPolyline(frame)` 时，默认线性路径（含开放填充路径与 `connectNulls` 桥段）以及满足 `supportsClosedPath: true` 时的闭合/基线/堆叠上下边界均统一经 `projectCoordinatePolyline`（未提供 `projectPolyline` 时自动按相邻顶点逐段委托 `projectCoordinateSegment` 并无缝拼接为连续子路径；基线/堆叠闭合对任意维 `roles.length >= 2` 仅替换次角色 `roles[1]`）投影为 `ReadonlyArray<PathCommand>`；二维正交阶梯曲线先在映射角色空间插入正交转折点，再经 `projectCoordinatePolyline` 沿坐标几何投影。缺少 `mapRoles` 时退回直接连接投影数据顶点。屏幕空间数据样条曲线（`catmullRom`、`cardinal`、`basis`、`monotoneX`、`monotoneY`、`natural`）继续基于投影后的数据顶点执行样条插值，避免在已拟合坐标曲线之上二次拟合失真。
     - **Axis 基线**：`AxisBaselineLayout` 以 `commands: ReadonlyArray<PathCommand>` 替代 `curve: CoordinateCurve`；通用曲轴布局回退优先委托 `projectCoordinateSegment`（继承坐标系闭式优化或默认采样拟合），对仅实现 `projectRoles` 的极简自定义坐标系复用 `sampleCurveCommands` 采样拟合，不再硬编码 40 点折线。
     - **Grid 网格线**：`CoordinateGuideCapability.projectGridLine` 返回类型改为 `ReadonlyArray<PathCommand> | null`，并引入 `canProjectGridLine` 与 `projectCoordinateGridLine`，优先级唯一确定为：
       1. `projectGridLine === null`：该坐标系显式不绘制网格，静默跳过（如 `cartesian1D`）；
       2. `typeof projectGridLine === 'function'`：优先调用坐标系覆写（单次返回 `null` 仅跳过该网格线，抛出异常统一包装为 `RetikzPlotError` 并保留 `cause`）；
       3. `projectGridLine === undefined` 且为满足 `canProjectSegment(frame)` 的**二维**坐标系（`roles.length === 2`）：自动启用二维正交默认投影——固定当前角色为 `coordinate`，扫描唯一正交角色的视觉跨度（`roleRanges?.[otherRole] ?? frame.roleScales?.[otherRole]?.range()`），若坐标系覆写了 `projectSegment` 则直接继承其闭式结果，若未覆写则沿正交范围采样拟合（正交角色由 `adjustmentBoundary.isCyclic(otherRole)` 声明为循环闭合时启用周期闭合拟合）；
       4. 其余情况（一维或三维及以上，或未提供 `projectSegment` 且 `supportsSegmentProjection === false` / 缺少 `projectMappedRoles`）：无默认网格能力，作者显式启用 `guide.grid` 时 fail-loud，主题默认网格静默跳过。

理由：

1. **彻底消除平行几何契约与内置白名单**：直接复用 `@retikz/core` 的 `PathCommand` 与 `@retikz/math` 的向心 Catmull-Rom 拟合，与 [ADR-034](./034-coordinate-contract-decoupling.md) 复用 `IRShapeValue` 的设计完全同构，内置笛卡尔 / 极坐标与任意第三方曲线坐标系享有完全平等的表达力。
2. **零样板默认可用、按需闭式优化**：自定义坐标系只需提供 `projectMappedRoles` 与 `roleScales`，即可在任意维度自动获得平滑拟合的轴基线、Link 坐标连线与 Path 坐标折线，并在二维下自动获得正交曲线网格线；高频或具解析几何特征的坐标系通过覆写返回闭式 `line` / `arc` / `ellipseArc` 或保角折线，兼顾通用性、渲染精度与路径紧凑度。
3. **保持严格单向分层**：`PathCommand` 为纯几何命令值原子，不破坏 `contract` / `providers` / `resolve` 与 Core 场景树构造的解耦边界。

## 基础数据结构与公开契约

以下契约均归属 `@retikz/plot`，**不修改持久化 `IRPlot` Schema**；`PathCommand` 直接引用 `@retikz/core` 公开类型，不在 `@retikz/plot` 重复声明或转手导出。

### 1. 新增坐标曲线采样与统一投影契约（归属 `@retikz/plot` 并从包根公开导出）

```ts
/** 坐标曲线采样与拟合选项 */
export type SampleCurveCommandsOptions = Readonly<{
  /**
   * 起止端点之间的内部采样点数（非负有限整数）
   * @default 16
   */
  samples?: number;
  /**
   * 采样点列的拟合策略：`'smooth'` 在非共线时用向心 Catmull-Rom 拟合为 `cubic` 贝塞尔链、共线时折叠为单段 `line`；`'polyline'` 直接输出折线 `line` 序列
   * @default 'smooth'
   */
  fit?: 'smooth' | 'polyline';
  /**
   * 是否按周期闭合环拟合（首尾使用循环切向并追加 `close` 命令）
   * @default false
   */
  closed?: boolean;
}>;

/** 沿参数区间 `[0, 1]` 采样投影函数并生成 Core `PathCommand` 曲线序列；有效点不足 2 个或退化为单点时返回 `null` */
export declare const sampleCurveCommands: (
  samplePoint: (t: number) => Position | null,
  options?: SampleCurveCommandsOptions,
) => Array<PathCommand> | null;

/** 判断坐标帧是否支持任意维度映射空间线段投影（提供 `projectSegment`，或未显式关闭 `supportsSegmentProjection: false` 且具备 `projectMappedRoles`） */
export declare const canProjectSegment: (frame: CoordinateFrame) => boolean;

/**
 * 将任意维度映射角色空间线段 `from → to` 投影为 Core `PathCommand` 序列
 * @description 优先调用 `frame.projectSegment`；未提供时对满足 `canProjectSegment` 的坐标帧执行参数线性插值采样与曲线拟合兜底；不支持时抛出 `RetikzPlotError`
 */
export declare const projectCoordinateSegment: (
  frame: CoordinateFrame,
  from: ReadonlyArray<number>,
  to: ReadonlyArray<number>,
  options?: SegmentProjectionOptions,
) => ReadonlyArray<PathCommand> | null;

/** 判断坐标帧是否支持折线投影（提供 `projectPolyline` 或满足 `canProjectSegment`） */
export declare const canProjectPolyline: (frame: CoordinateFrame) => boolean;

/**
 * 将任意维度映射角色空间有序顶点序列投影为连续 Core `PathCommand` 序列
 * @description 优先调用 `frame.projectPolyline`；未提供时逐段委托 `projectCoordinateSegment` 并将各段首尾衔接为连续子路径，`options.closed` 为 `true` 时闭合回连首点；顶点不足 2 个返回 `null`，不支持时抛出 `RetikzPlotError`
 */
export declare const projectCoordinatePolyline: (
  frame: CoordinateFrame,
  vertices: ReadonlyArray<ReadonlyArray<number>>,
  options?: PolylineProjectionOptions,
) => ReadonlyArray<PathCommand> | null;

/** 判断坐标系是否具备网格线投影能力（显式提供 `guides.projectGridLine` 函数，或未显式关闭 `guides.projectGridLine !== null` 且为满足 `canProjectSegment` 的二维坐标帧） */
export declare const canProjectGridLine: (
  frame: CoordinateFrame,
  guides?: Pick<CoordinateGuideCapability, 'projectGridLine'>,
) => boolean;

/**
 * 将单条网格线投影为 Core `PathCommand` 序列
 * @description `guides.projectGridLine === null` 返回 `null`；提供函数时直接调用；省略时对满足 `canProjectSegment` 的二维坐标帧沿唯一正交角色范围采样拟合（优先继承 `frame.projectSegment`，循环角色启用周期闭合）；不支持时抛出 `RetikzPlotError`
 */
export declare const projectCoordinateGridLine: (
  frame: CoordinateFrame,
  guides: Pick<CoordinateGuideCapability, 'projectGridLine'> | undefined,
  context: CoordinateGridLineContext,
) => ReadonlyArray<PathCommand> | null;
```

### 2. `CoordinateFrame` 与 `CoordinateFrameOptions` 变更（归属 `@retikz/plot`）

其余已有成员保持不变：

- **新增**：`supportsSegmentProjection?: boolean`
  - 省略时：具备 `projectSegment` 或 `projectMappedRoles` 的坐标帧默认支持任意维度线段/折线投影（及二维网格默认投影）；
  - 显式设为 `false` 时：关闭默认采样拟合兜底，仅当显式提供对应投影回调时可用。
- **变更**：`projectSegment` 返回值由 `Array<Position> | null` 变更为 `ReadonlyArray<PathCommand> | null`：
  ```ts
  projectSegment?: (
    from: ReadonlyArray<number>,
    to: ReadonlyArray<number>,
    options?: SegmentProjectionOptions,
  ) => ReadonlyArray<PathCommand> | null;
  ```
- **变更**：`projectPolyline` 返回值由 `Array<Position>` 变更为 `ReadonlyArray<PathCommand> | null`：
  ```ts
  projectPolyline?: (
    vertices: ReadonlyArray<ReadonlyArray<number>>,
    options?: PolylineProjectionOptions,
  ) => ReadonlyArray<PathCommand> | null;
  ```
- **`CoordinateFrameOptions`**（`createCoordinateFrame` 第四参数）同步纳入 `supportsSegmentProjection` 及更新后的 `projectSegment`、`projectPolyline` 签名。

### 3. 空间引导几何契约变更（归属 `@retikz/plot`）

- **移除**：从 `@retikz/plot` 契约与包根公开面删除 `CoordinateCurve`。
- **变更 `AxisBaselineLayout`**：
  ```ts
  /** 坐标轴基线布局 */
  export type AxisBaselineLayout = Readonly<{
    /** 轴基线二维几何路径命令（复用 Core `PathCommand` 纯几何原语） */
    commands: ReadonlyArray<PathCommand>;
    /** 可选端点箭头样式（复用 Core `IRPathArrow` 值原子；仅支持箭头的坐标系产出） */
    arrow?: IRPathArrow;
  }>;
  ```
- **变更 `CoordinateGuideCapability.projectGridLine`**：
  ```ts
  /**
   * 将单条网格线投影为 Core `PathCommand` 二维几何路径（可选）
   * @description 设为 `null` 表示该坐标系显式不绘制网格（如一维直线轴），静默跳过；省略（`undefined`）时，满足 `canProjectSegment` 的二维坐标系自动启用正交参数采样拟合兜底，一维或三维及以上坐标系在作者显式启用 `guide.grid` 时 fail-loud；提供函数时返回 `null` 表示该位置无可绘网格线
   */
  projectGridLine?: ((context: CoordinateGridLineContext) => ReadonlyArray<PathCommand> | null) | null;
  ```

## 行为、失败语义与兼容性

- **默认行为**：
  - **内置坐标系闭式优化**：
    - `cartesian2D` / `cartesian1D`：`projectSegment` 与 `projectPolyline` O(1) 返回精确 `move` + `line`（闭合时追加 `close`）；`cartesian2D` 网格线返回精确两顶点 `move` + `line`；`cartesian1D` 维持 `projectGridLine: null` 静默跳过网格；
    - `polar2D`（`polar` 模式）：径向段返回精确 `line`，等正半径弧段（含轴基线、同心圆网格、Link/Path 等半径边）返回精确闭式 `arc`（整圆自动对应完整 360° 弧并下沉为整圆路径），变半径螺旋段走 `sampleCurveCommands` 平滑三次贝塞尔拟合；
    - `polar2D`（`chord` 模式）：`projectSegment` 沿角向骨架输出保尖角折线 `line`，`projectPolyline` 直接连接投影顶点输出保尖角多边形折线，不因默认平滑拟合磨圆雷达图顶点；
    - `polar1D`：`continuousAngle: true` 时 `projectSegment` 返回精确 `arc`，`continuousAngle: false` 时返回精确弦折线；径向网格线维持精确 `move` + `line`。
  - **自定义坐标系默认零样板兜底**：
    - 任意 1D / 2D / N-D 自定义坐标系只要提供 `projectMappedRoles`（且未设 `supportsSegmentProjection: false`），自动支持 Link 坐标连线与通用曲轴基线平滑拟合；同时提供 `mapRoles` 时自动支持 Path 坐标折线（含开放填充路径与二维阶梯曲线；闭合及基线/堆叠区域仍遵循 `supportsClosedPath: true` 门禁）；直线/仿射映射经共线检测自动折叠为单段 `line`；
    - 任意 2D 自定义坐标系满足 `canProjectSegment(frame)` 时，省略 `guides.projectGridLine` 即可自动渲染沿正交角色跨度（`roleRanges?.[otherRole]` 或 `frame.roleScales?.[otherRole]?.range()`）投影的网格线（若实现了 `projectSegment` 则直接继承其闭式优化，否则按默认采样拟合并在循环正交角色上启用周期闭合）；
    - 仅提供 `projectRoles`（无 `projectMappedRoles`）的自定义坐标系：通用曲轴基线对连续数值刻度通过 `sampleCurveCommands` 平滑拟合、对离散刻度直连刻度点；`PathMark` 退回直接连接投影数据顶点；`LinkMark` 坐标连线与显式网格继续报错。
  - **采样空洞与多子路径保护**：
    - `sampleCurveCommands` 遇中间非有限/`null` 采样点时按连续有效采样段切分独立子路径，不跨空洞连弦；`closed: true` 遇任一采样失败时退化为开放有效子路径，不跨空洞闭合；
    - `projectCoordinatePolyline` 拼接多段 `PathCommand[]` 时维护当前游标与子路径起点（遇 `close` 重置游标至子路径起点），遇单段返回 `null` 或非连续跳变则断开开启新 `move` 子路径，且仅在单一未断开子路径上追加 `close`；
    - `LinkMark` 的 `ribbon` 中心线仅接受单一连续开放路径，多子路径或含 `close` 时 fail-loud 报错。
  - **网格同组直段合并优化保留**：当同一网格分组（主网格或次网格）内所有网格线命令均为单段开直线 `[move, line]` 时，下沉阶段继续合并为单个 `IRPath` 以保持输出紧凑。
  - **路径曲线语义对齐**：`PathMark` 在 `supportsAxisMonotoneCurve: false`（如 `polar2D`）下将 `monotoneX` / `monotoneY` 回退为 `linear` 后，产物与显式 `curve: 'linear'` 完全一致（连续极坐标螺旋段表现为平滑 `cubic`，等半径段表现为精确 `arc`，`chord` 模式表现为精确折线 `line`）。
- **失败与诊断**：
  - `sampleCurveCommands` 收到非法 `samples`（非有限数、负数或非整数）时 fail-loud 抛出 `RetikzPlotError`；
  - `projectCoordinateSegment` / `projectCoordinatePolyline` 收到不支持该能力的坐标帧（`supportsSegmentProjection: false` 或缺少 `projectMappedRoles` 且未提供对应覆写）时，fail-loud 抛出 `RetikzPlotError`；
  - `projectCoordinateSegment` 收到维度长度与 `frame.roles.length` 不匹配或起止端点无法投影为有限点时返回 `null`（Link 对缺失字段继续按行级诊断跳过，对非法投影失败继续 fail-loud）；
  - 网格能力按四级优先级判定：当 `guides.projectGridLine === undefined` 且不满足 `frame.roles.length === 2 && canProjectSegment(frame)` 时，或缺少刻度角色 `frame.roleScales?.[role]`，或二维默认兜底缺少可用正交跨度（`roleRanges?.[otherRole]` 与 `frame.roleScales?.[otherRole]?.range()` 均不可用或非有限）时，作者显式启用并派发到当前帧的 `guide.grid` fail-loud 抛出 `RetikzPlotError`，主题默认网格静默跳过；`projectCoordinateGridLine` 直接调用方在无能力时抛出 `RetikzPlotError`；
  - 自定义 `guides.projectGridLine` 抛出非 `RetikzPlotError` 异常时继续统一包装为 `RetikzPlotError` 并保留 `cause`；
  - `properties.projection` 继续经 `parseSegmentProjection` fail-loud 校验，不因存在默认采样兜底而静默忽略未声明或非法的投影参数；
  - 任意 `PathCommand[]` 若包含非有限坐标/角度、非正半径，或无有效可绘命令，下沉阶段判定为退化曲线并返回 `null`（跳过单条退化网格/基线，Link 仍按非法投影 fail-loud）。
- **兼容性 / breaking**：
  - 属于 `@retikz/plot` `0.2.x` Alpha 阶段对扩展契约的破坏性统一，直接删除旧类型与旧返回形态，不保留别名、兼容层或双轨：
    - 移除公开类型 `CoordinateCurve`；
    - `AxisBaselineLayout.curve` 替换为 `AxisBaselineLayout.commands: ReadonlyArray<PathCommand>`；
    - `CoordinateFrame.projectSegment`、`CoordinateFrame.projectPolyline` 与 `CoordinateGuideCapability.projectGridLine` 返回值统一变更为 `ReadonlyArray<PathCommand> | null`；
    - 行为变更：此前省略 `projectSegment` / `projectPolyline` / `guides.projectGridLine` 但具备 `projectMappedRoles` 的自定义坐标系，在 Link 坐标连线、Path 坐标折线与二维网格线上由报错或直连顶点变为自动参数采样拟合兜底（如需显式禁用默认兜底，设置 `supportsSegmentProjection: false` 或 `guides.projectGridLine: null`）；`polar2D` 连续模式的等半径段与螺旋段由多点折线升级为精确 `arc` 与拟合 `cubic`。
- **React / Vanilla 等价性**：
  - 本决策不修改持久化 `IRPlot` Schema 与 authoring 输入结构，`@retikz/plot-react`、`@retikz/plot-vanilla`、`@retikz/chart` 与 JSON IR 仍通过同一 `definitions.coordinates` 注入自定义坐标系定义，三端天然等价，无需在 adapter 层新增差异逻辑或特判。
