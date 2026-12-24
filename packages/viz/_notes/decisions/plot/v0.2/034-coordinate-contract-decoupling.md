---
description: 将笛卡尔与极坐标从 Plot contract 层抽离为普通内置 provider，以 Core 节点几何统一 CellGeometry 并建立默认多点采样兜底与闭式优化覆盖机制
keywords: CoordinateFrame、CoordinateDefinition、CellGeometry、CoordinateCell、CellProjectionOptions、CoordinateGridLoweringContext、densifyCellContour、projectCell、lowerAxis、GuideContext、coordinate
---

# ADR-034：坐标系契约与内置坐标系实现解耦

- 状态：Accepted
- 决策日期：2026-12-24
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标角色与局部投影](../settled/coordinate-projection.md)
- 修订：[009](./009-polar-interpolation.md) 与 [031](./031-cartesian-1d-direction-and-axis-text-orientation.md) 中向公共 contract 暴露内置坐标系帧类型与特化引导上下文的接口约定

## 背景与目标

Plot 已在 Schema 与注册表层将坐标系收敛为开放的 `CoordinateDefinition` 注册模型，但当前运行时 `contract` 与消费管线仍存在四处与内置笛卡尔／极坐标强耦合的设计：

1. **内置坐标系帧类型滞留 `contract` 层**：`CartesianCoordinateFrame`、`Cartesian1DCoordinateFrame`、`PolarCoordinateFrame`、`Polar1DCoordinateFrame` 直接定义在坐标系公共契约中并部分从包根公开导出，消费方通过内置类型守卫向下转型并分叉绘图区装饰形状与网格下沉逻辑，外部坐标系无法享有同等能力；
2. **`CellGeometry` 以封闭三态联合写死特化几何**：`CellGeometry` 硬编码 `'rect' | 'sector' | 'contour'`，仅允许笛卡尔矩形和极坐标扇区走闭式快路；第三方坐标系无法输出其他 Core 扩展形状（如平行四边形、椭圆扇区或自定义注册形状），且区间图元与定位器内部多处硬编码 `kind === 'rect'` 与 `shape.type === 'sector'` 分支（包括 `cornerRadius` 改写与扇区锚点反推）；
3. **区间图元缺少坐标系无关的通用采样兜底**：未显式实现 `projectCell` 的二维自定义坐标系在绘制区间图元时直接报错，无法自动复用基础点投影与边界采样能力生成闭合多边形；
4. **坐标轴引导契约拆成内置与扩展双轨**：`GuideContext` 在 `contract` 层直接引用 `PolarCoordinateFrame | Cartesian1DCoordinateFrame` 并写死 `projectX`、`projectY`、`xTicks`、`yTicks`、`angularTicks`、`radialTicks` 等内置字段，导致坐标系解析上下文同时暴露专供内置坐标系的 `lowerGuide` 与专供外部坐标系的 `lowerCustomAxis`。

本决策的目标是把笛卡尔（一维／二维）与极坐标（一维／二维）彻底抽离出 `contract` 层，使其在契约、注册、投影、绘图区装饰、轴与网格下沉上与任意外部坐标系完全平等；同时将 `CellGeometry` 对齐 Core 节点几何，建立“默认多点采样多边形兜底 + 坐标系按需闭式优化覆盖”的统一区间投影机制。

## 决策：单一坐标系契约、Core 原生单元几何与默认采样兜底

1. **抽离全部内置坐标系帧类型与特化引导上下文**：
   - `contract` 层只保留坐标系无关的 `CoordinateFrame`、`CoordinateDefinition`、`CoordinateDefinitionResolveContext`、`CoordinateResolution`、`CoordinateCell`、`CellGeometry` 与 `LoweredGuide`；
   - 移除公共契约中的 `CartesianCoordinateFrame`、`Cartesian1DCoordinateFrame`、`PolarCoordinateFrame`、`Polar1DCoordinateFrame`、`GuideContext` 与 `GuideLowerer`，其内部帧结构与专用轴／网格构建下沉为对应内置坐标 provider 的私有实现；
   - 内置笛卡尔与极坐标和外部自定义坐标系完全经同一 `CoordinateDefinition` 注册、解析与能力消费路径工作，管线与定位器不得对内置坐标系类型或具体 Core 形状名称做白名单分叉。

2. **将坐标系专属视觉能力收口到 `CoordinateFrame` 开放能力字段**：
   - **绘图区几何**：`CoordinateFrame` 新增可选 `plotAreaGeometry?: CellGeometry`；当 `supportsPlotArea !== false` 时，提供该字段则按其描述绘制绘图区背景与边框（如极坐标提供圆形几何），省略时默认按 `plotArea` 绘制轴对齐矩形；
   - **帧级网格下沉**：`CoordinateFrame` 新增可选 `lowerGridLayers?: (context: CoordinateGridLoweringContext) => Array<IRScope> | undefined`；需要复用已解析坐标帧快速下沉网格图层时直接调用该能力，未提供或返回 `undefined` 时统一回退到完整坐标解析，不再按内置坐标系类型分支；
   - **引导轴统一入口**：`CoordinateDefinitionResolveContext` 移除专供内置坐标的 `lowerGuide`，将通用曲线／角色轴下沉统一为 `lowerAxis`；各坐标系（内置或外部）既可在 `resolve` 中调用 `lowerAxis` 复用基于 `CoordinateFrame` 的通用轴下沉，也可按自身几何直接产出 `axisLayers` 与 `gridLayers`。

3. **以 Core 原生节点几何重塑 `CellGeometry`，并建立默认多点采样兜底 + 闭式覆写**：
   - `CellGeometry` 从封闭枚举 `'rect' | 'sector' | 'contour'` 改为面向 Core `IRNode` 的开放投影描述（`position`、`anchor?`、`shape?`、`minimumSize?`、`cornerRadius?`），不可渲染或退化单元直接以 `null` 表示；
   - `CellProjectionOptions` 新增可选 `cornerRadius?: number`，由单元投影方按自身几何形态决定如何消费圆角（例如闭式矩形、参数化扇区或直边多边形轮廓），图元下沉不再特判具体形状名称搬运参数；
   - **默认兜底**：对于声明为二维（`roles.length === 2`）、提供 `roleScales` 与 `projectMappedRoles` 且未显式禁用 `supportsCellProjection: false` 的任意坐标系，即使未实现 `projectCell`，区间图元也默认通过统一边界采样逻辑（`densifyCellContour`）投影为闭合 `contour` 多边形节点——`connection: 'straight'` 时每边 1 段直连四角，`connection: 'coordinate'` 时沿四边多点采样；
   - **闭式／自定义优化**：任意坐标系（包括内置 `cartesian2D`、`polar2D` 与外部插件坐标系）均可通过可选 `projectCell(cell, options)` 覆写默认采样，直接产出闭式矩形、扇区或任意已在 Core 注册的 `IRShapeValue`（含自定义几何优化与语义 `anchor`），避开多点采样开销；
   - 锚点解析与定位器统一消费 `CellGeometry.anchor ?? CellGeometry.position`，不再从已下沉节点按 `shape.type === 'sector'` 硬编码反推。

4. **去除 `contract` 中的极坐标专属常量命名**：
   - 将曲线默认细分采样常量从 `RETIKZ_POLAR_SEGMENT_SAMPLES` 更名为坐标系无关的 `DEFAULT_CURVE_SAMPLES`（数值维持 `16`）。

理由：

1. **内置与扩展同源**：遵循统一 Definition／registry／capability 原则，任何外部坐标系（椭圆、三元、等轴测、地理投影等）与内置笛卡尔／极坐标享有完全一致的绘图区、网格、轴与闭式单元几何能力。
2. **消除平行几何 IR**：`@retikz/core` 与 `@retikz/extension` 已具备可扩展的 `IRShapeValue`／`ShapeDefinition` 体系；让 `CellGeometry` 直接对齐 Core 节点几何，避免在 Plot 中另建平行形状注册表与二次翻译层。
3. **默认可用且可优化**：任意二维非线性坐标系接入基础点投影后即可零样板获得正确的采样多边形区间能力；高频坐标系通过 `projectCell` 覆写获得 O(1) 闭式图元，兼顾扩展性与渲染精度／性能。

## 基础数据结构与公开契约

以下契约均归属 `@retikz/plot`，不修改持久化 `IRPlot` Schema。

### 1. 单元投影契约（变更）

```ts
/** 曲线边默认细分插值点数（不含起止端点） */
export const DEFAULT_CURVE_SAMPLES = 16;

/** 坐标单元投影选项 */
export type CellProjectionOptions = {
  /** 默认沿坐标几何连接；straight 直接连接投影后的角点 */
  connection?: CoordinateConnection;
  /** 当前坐标系接受并已校验的单元投影覆盖参数 */
  projection?: JsonObject;
  /** 作者声明的节点圆角半径（用户坐标单位）；由投影方按产出几何形态消费 */
  cornerRadius?: number;
};

/** 坐标单元投影得到的 Core 节点几何描述 */
export type CellGeometry = {
  /** 写入 Core IRNode.position 的基准位置 */
  position: Position;
  /** 语义锚点（供 datumAnchor 与 locator 使用）；省略时等于 `position` */
  anchor?: Position;
  /** 目标 Core 节点形状；省略时使用 Core 默认矩形 */
  shape?: IRShapeValue;
  /** 可选节点最小尺寸布局（如闭式矩形宽高） */
  minimumSize?: NonNullable<IRNode['layout']>['minimumSize'];
  /** 透传给 Core 节点顶层的圆角半径（若已写入 `shape.params` 则省略） */
  cornerRadius?: number;
};
```

- **新增能力判断与统一投影入口**（归属 `@retikz/plot` 契约层）：
  - `canProjectCell(frame: CoordinateFrame): boolean`：当 `frame.projectCell !== undefined` 或（`frame.supportsCellProjection !== false` 且 `frame.roles.length === 2` 且 `frame.projectMappedRoles !== undefined`）时返回 `true`。
  - `projectCoordinateCell(frame: CoordinateFrame, cell: CoordinateCell, options?: CellProjectionOptions): CellGeometry | null`：优先调用 `frame.projectCell(cell, options)`；未提供时对满足 `canProjectCell(frame)` 的二维坐标帧执行默认多点采样，产出闭合 `contour` 几何（有效顶点不足 3 个或无法计算包围盒中心时返回 `null`）；不满足能力条件时抛出 `RetikzPlotError`。
- **移除的旧契约符号**：
  - 移除 `RETIKZ_POLAR_SEGMENT_SAMPLES`（由 `DEFAULT_CURVE_SAMPLES` 替代）；
  - 移除 `CellProjectableCoordinate`、`hasProjectCell`、`cellGeometryAnchor`、`isRenderableCellGeometry`。

### 2. 坐标帧与网格下沉契约（变更）

```ts
/** 在已有坐标帧上直接下沉网格图层时提供的上下文 */
export type CoordinateGridLoweringContext = Readonly<{
  /** 需要下沉网格的坐标轴引导配置列表 */
  gridGuides: ReadonlyArray<IRPlotAxisGuide>;
  /** 可选数据来源追踪上下文 */
  provenance?: ProvenanceContext;
  /** 可选的角色引导范围覆盖 */
  guideRoleRangeOverrides?: Partial<Record<DimensionRole, readonly [number, number]>>;
  /** 当前作用域内的图元列表 */
  marks: ReadonlyArray<IRPlotMark>;
}>;
```

- **`CoordinateFrame`** 变更（其余已有成员保持不变）：
  - 新增 `supportsCellProjection?: boolean`：显式设为 `false` 时关闭默认二维采样兜底；省略时按二维 `projectMappedRoles` 能力自动决定。
  - 变更 `projectCell?: (cell: CoordinateCell, options?: CellProjectionOptions) => CellGeometry | null`：返回值改为可空 Core 原生 `CellGeometry`，用于覆写默认多点采样。
  - 新增 `plotAreaGeometry?: CellGeometry`：声明当前坐标系绘图区背景／边框几何；省略且 `supportsPlotArea !== false` 时回退为 `plotArea` 轴对齐矩形。
  - 新增 `lowerGridLayers?: (context: CoordinateGridLoweringContext) => Array<IRScope> | undefined`：在已有坐标帧上直接下沉网格图层；未提供或返回 `undefined` 时由管线回退到完整坐标解析。
- **`CoordinateFrameOptions`**（`createCoordinateFrame` 第四参数）同步支持 `supportsCellProjection`、`plotAreaGeometry`、`lowerGridLayers` 与新签名 `projectCell`。
- **移除的公开／契约内置帧类型**：
  - 从 `contract` 与 `@retikz/plot` 包根移除 `CartesianCoordinateFrame`、`Cartesian1DCoordinateFrame`、`PolarCoordinateFrame`、`Polar1DCoordinateFrame`。

### 3. 坐标解析与引导契约（变更）

- **`CoordinateDefinitionResolveContext`** 变更（其余已有成员保持不变）：
  - 移除 `lowerGuide: (guide: IRPlotAxisGuide, ctx: GuideContext, provenance?: ProvenanceContext) => LoweredGuide`。
  - 将 `lowerCustomAxis` 更名为 `lowerAxis: (frame: CoordinateFrame, guide: IRPlotAxisGuide, fontSize: number, provenance?: ProvenanceContext) => LoweredGuide`，作为基于通用 `CoordinateFrame` 的标准轴下沉助手。
- **`contract/guide`** 变更：
  - 移除 `GuideContext` 与 `GuideLowerer`（同时从 `@retikz/plot` 包根移除）；保留 `LegendForm` 与 `LoweredGuide`。

## 行为、失败语义与兼容性

- **默认行为**：
  - 内置 `cartesian2D`、`cartesian1D`、`polar2D`、`polar1D` 的视觉渲染结果、布局边距、轴／网格表现与图元输出保持等价：`cartesian2D` 通过 `projectCell` 产出闭式矩形、`polar2D` 在 `polar` 模式下通过 `projectCell` 产出闭式 `sector` 并在 `chord`／`straight` 模式下产出 `contour`；
  - 任意未提供 `projectCell` 的二维自定义坐标系，只要提供了 `roleScales` 与 `projectMappedRoles` 且未设置 `supportsCellProjection: false`，在绘制区间图元时自动走默认采样多边形兜底：`connection: 'straight'` 直连四角并透传 `cornerRadius`，`connection: 'coordinate'` 按 `DEFAULT_CURVE_SAMPLES` 沿四边细分采样成闭合 `contour`（密采样曲线边默认不对中间采样点逐点倒圆角，需要圆角处理的曲线坐标系通过 `projectCell` 自行实现闭式几何）；
  - 绘图区背景与边框默认沿用 `frame.plotAreaGeometry`，未提供时按 `plotArea` 绘制矩形。
- **失败与诊断**：
  - 非二维坐标系（如一维坐标）、缺少 `projectMappedRoles` 且未提供 `projectCell` 的坐标系、或显式声明 `supportsCellProjection: false` 的坐标系，在绘制区间图元时继续 fail-loud 抛出 `RetikzPlotError`；
  - 缺少对应角色的 `roleScales` 或区间端点非有限时，保持既有报错或跳过语义；
  - `projectCell` 或默认采样返回 `null`（如退化扇区或有效顶点不足 3 个的轮廓）时跳过该数据项，不产出非法 Core 节点；
  - `properties.projection` 与伴生投影通道继续通过 `CoordinateDefinition.projectionSchemas` 与 `validateCellProjection` fail-loud 校验，不因存在默认采样兜底而静默忽略非法投影覆盖。
- **兼容性 / breaking**：
  - 属于 `@retikz/plot` `0.2.x` 阶段对扩展契约的破坏性收敛，直接删除旧类型与旧函数，不保留别名、兼容层或新旧双轨：
    - 移除公开类型 `Cartesian1DCoordinateFrame`、`PolarCoordinateFrame`、`GuideContext`、`GuideLowerer`、`CellProjectableCoordinate` 与函数 `hasProjectCell`、`cellGeometryAnchor`、`isRenderableCellGeometry`；
    - 变更 `CellGeometry` 结构与 `CoordinateFrame.projectCell` 返回签名；
    - 变更行为：此前未提供 `projectCell` 但具备二维 `roleScales` 与 `projectMappedRoles` 的自定义坐标系在区间图元上由 fail-loud 变为默认多点采样多边形（若自定义坐标系确实不支持面投影，需显式声明 `supportsCellProjection: false`）；
    - `RETIKZ_POLAR_SEGMENT_SAMPLES` 更名为 `DEFAULT_CURVE_SAMPLES`；`CoordinateDefinitionResolveContext.lowerCustomAxis` 更名为 `lowerAxis` 并移除 `lowerGuide`。
- **React / Vanilla 等价性**：
  - 本决策不修改 `IRPlot` Schema 与 authoring 输入结构，`@retikz/plot-react`、`@retikz/plot-vanilla` 与 JSON IR 通过同一 `definitions.coordinates` 注入自定义 `CoordinateDefinition`，三端天然等价，无需在 adapter 层新增特判或差异选项。
