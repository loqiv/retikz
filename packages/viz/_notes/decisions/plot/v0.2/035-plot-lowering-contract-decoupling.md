---
description: 将 Plot 领域的 contract、providers 与 resolve 层同 Core 场景树 IR 构造解耦，保留 Core 值原子与通道写回钩子，将轴、网格与图元下沉统一收口到 pipeline 层
keywords: CoordinateFrame、CoordinateResolution、CoordinateGuideCapability、CoordinateAxisLayout、CoordinateCurve、MarkChannels、ChannelDefinition、Plot、Core IR、lowering
---

# ADR-035：Plot 领域契约与 Core IR 下沉解耦

- 状态：Accepted
- 决策日期：2026-12-25
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标角色与局部投影](../settled/coordinate-projection.md)、[轴、网格与刻度布局](../settled/guide-axes.md)
- 修订：[034](./034-coordinate-contract-decoupling.md) 中挂于坐标帧的轴与网格 Core IR 下沉契约，以及 [023](./023-closed-mark-vocabulary.md) 封闭图元集合后的下沉归属边界

## 背景与目标

`@retikz/plot` 的既定单向分层为 `shared → schemas → contract → providers → resolve → pipeline`，其中 `contract` / `providers` / `resolve` 负责可视化领域契约、内置实现与确定化解析，`pipeline` 才负责把确定态下沉为 Core IR。但在当前设计中，“复用 Core 图形值原子”与“提前构造 Core 场景树 IR”混在一起，产生四处架构耦合：

1. **空间坐标帧混入 Core IR 引导下沉**：`CoordinateFrame` 同时承担纯空间投影与 `lowerAxis` / `lowerGrid`（直接产出 `IRScope`），使图元、位置调整与定位器共用的坐标帧携带引导下沉闭包与 `IRScope` / `IRPlotAxisGuide` / `TextBlockMeasurer` / `ProvenanceContext` 依赖，并暴露了依赖空对象 `{}` 哨兵的三态范围覆盖语义。
2. **解析阶段倒置调用下沉并反解析 `IRScope`**：坐标解析阶段为了执行轴溢出留白收敛，先回调下沉产出完整 `IRScope`，再由 `refineAxisReserve` 反向遍历 `IRScope` 树提取文本节点并重新测量；网格则由各坐标系 provider 各自重复实现主次网格刻度、去重、样式与 `IRScope` 组装，导致外部自定义坐标系接入网格与自定义轴的门槛极高。
3. **封闭图元集合的下沉与内部锚点契约滞留上游层**：Plot 图元已按 ADR-023 收敛为封闭内置集合，但图元的 Core IR 构造仍留在 `providers` 层，且仅用于下沉阶段的锚点注册与节点装配契约滞留在 `contract` 层。
4. **语义通道结果混入 Core 宿主投递闭包**：`MarkChannels` 同时承载供位置调整、自动留白与图例消费的纯语义求值器，以及仅供下沉阶段写入 `IRNode` / `IRPath` 的投递项列表，迫使纯语义消费者依赖 Core 场景节点类型。

本决策的目标是明确“Core 值原子 / 宿主服务复用”与“Core 场景树 IR 构造”的边界：保留前者以免造平行图形 IR，将后者彻底从 `contract`、`providers` 与 `resolve` 中抽离并统一收口至 `pipeline`。

## 决策：复用 Core 值原子与服务，将 Core 场景树下沉收口至 pipeline 层

1. **确立两类 Core 依赖的分界线**：
   - **允许跨层复用的 Core 能力**：Core 基础图形值原子与词汇（如 `IRGraphicStyle`、`IRPaintValue`、`IRShapeValue`、`IRTextBlock`、`IRFont`、`IRBoxSize`、`IRPathArrow`、`NodeTextAlign`、`Side`、`PathLabelPosition`、`CanonicalTheme`、`ThemeMode`）、Core 无状态纯工具，以及宿主文本测量服务（`TextBlockMeasurer`、`TextBlockMetrics`）。Plot 不另造平行样式、形状或文本契约。
   - **由 `pipeline` 独占的 Core 场景树构造**：`IRScope`、`IRNode`、`IRPath`、`IRStep`、`IRCoordinate`、`IRChild`、`IRScene` 的构造组装，以及图层 `zIndex`、`defaults`、溯源标识、锚点注册与通道写回执行，统一收归 `pipeline`；`providers` 与 `resolve` 不再构造、返回或反解析 `IRScope` / `IRChild`。

2. **将空间引导能力从 `CoordinateFrame` 抽离为纯几何与布局契约**：
   - `CoordinateFrame` 移除 `lowerAxis` 与 `lowerGrid`，回归纯空间投影与几何契约（零 `IRScope` / `IRPlotAxisGuide` / `TextBlockMeasurer` / `ProvenanceContext` 依赖）。
   - 坐标系专属空间引导能力收口为独立的 `CoordinateGuideCapability`，作为可选成员挂在 `CoordinateResolution.guides` 上，采用纯几何与布局表达：
     - **网格几何原语（`projectGridLine`）**：坐标系只负责将单个 `(role, coordinate)` 映射为坐标无关的二维几何曲线 `CoordinateCurve`（`polyline` / `circle` / `arc`）；主/次网格刻度解析、重叠过滤、`bandPosition`、`includeDomain`、样式合并与 `IRScope` 发射全部收归 `pipeline` 单点实现。
     - **坐标轴几何布局（`layoutAxes`）**：坐标系（内置或自定义）产出纯领域布局结果 `CoordinateAxisLayout`（基线曲线、线段刻度、形状刻度位姿、已排布并缓存尺寸的 `tickLabels` 与独立 `title`）；省略时由 `resolve` 层通用曲轴布局兜底，同样产出 `CoordinateAxisLayout`。
   - **消除三态范围哨兵与 `IRScope` 反解析**：
     - `CoordinateAxisLayoutContext.roleRanges` 与 `CoordinateGridLineContext.roleRanges` 统一为二态语义：显式给出某角色时覆写该角色视觉跨度，省略该角色或省略整个对象时沿用坐标系自身布局范围（`undefined` 与 `{}` 等价）；网格的刻度投影坐标与 `includeDomain` 端点始终读取当前映射比例尺 `frame.roleScales[role]` 的真实映射范围（与 ADR-006 一致），与正交维度上的网格线跨度解耦。
     - `CoordinateGuideCapability` 可选提供 `axisRoleName` 将坐标位置角色映射为规范判重角色名，由集中调度入口在调用 `layoutAxes` 与 `projectGridLine` 前统一执行整批位置唯一性校验。
     - `CoordinateAxisReserveContext` 直接接收 `axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>`；由于 `AxisTextLayout` 已携带测定尺寸、坐标、旋转角与对齐方式，并结构化区分 `tickLabels` 与 `title`，溢出收敛不再反解析 `IRScope`、不再重复测量文本，也无需旁路状态区分标题与刻度标签。
   - 坐标轴与网格的最终 Core `IRScope` / `IRPath` / `IRNode` 发射（含形状刻度实例化、`zIndex`、溯源元数据与 `defaults`）统一在 `pipeline` 阶段执行。

3. **将封闭图元的 Core IR 下沉与下沉期辅助契约迁入 `pipeline`**：
   - `providers` 中的内置图元定义仅保留领域语义能力（Schema、字段收集、区间单元构造、位置调整目标、域留白能力与目标宿主分类），移除下沉回调；所有内置图元的 Core IR 构造、节点几何装配与锚点下沉上下文整体收归 `pipeline`。
   - 下沉入口的返回类型 `PlotLineageLowerResult` 归属 `pipeline` 层，并保持从 `@retikz/plot` 包根原名导出。

4. **分离通道的语义解析产物与 Core 写回执行**：
   - `ChannelDefinition.deliver`（`ChannelWriters`）作为开放视觉通道向开放 Core 宿主写入扩展属性的唯一显式扩展钩子保留在 `ChannelDefinition` 上，以保证内置与自定义通道同源且不另造平行视觉节点 IR。
   - `MarkChannels` 收敛为纯 Plot 语义通道结果，移除直接耦合 `IRNode` / `IRPath` / `IRNodeLabel` / `IRPathLabel` 的投递项列表，并移除仅供内部下沉使用的 `ChannelDelivery` 公开类型；`resolve` 阶段只完成通道值解析、诊断与描述符收集，Core 宿主投递器的绑定与执行收归 `pipeline`。

理由：

1. **恢复严格单向分层**：彻底消除 `resolve → pipeline` 的反向回调注入与 `IRScope` 反解析，使 `shared → schemas → contract → providers → resolve → pipeline` 的每层职责名副其实。
2. **避免平行 IR 又保持清晰边界**：继续复用 Core 值原子与 `ChannelDefinition.deliver` 开放写回口，不重复发明第二套样式/形状/节点属性体系；同时把场景树组装完全隔离开来。
3. **大幅降低坐标系扩展与维护成本**：自定义坐标系接入网格只需返回一个 `CoordinateCurve`，自动获得主次网格、密度、偏移、样式与溯源闭环；自定义轴只需输出几何与已排布文本，不再手写整套 Core `IRScope` 组装逻辑。

## 基础数据结构与公开契约

以下契约均归属 `@retikz/plot`，**不修改持久化 `IRPlot` Schema**。

### 1. 空间引导几何与布局契约（新增，归属 `contract` 层并从包根公开导出）

```ts
/** 坐标空间中的二维几何曲线（不耦合 Core Path/Scope，供轴基线与网格线共享） */
export type CoordinateCurve =
  | Readonly<{
      /** 折线或直线段 */
      kind: 'polyline';
      /** 有序屏幕顶点序列（至少 2 个有限点） */
      points: ReadonlyArray<Position>;
      /** 是否闭合回连首点；省略为 `false` */
      closed?: boolean;
    }>
  | Readonly<{
      /** 完整圆周 */
      kind: 'circle';
      /** 圆心屏幕坐标 */
      center: Position;
      /** 圆周半径（正有限数） */
      radius: number;
    }>
  | Readonly<{
      /** 圆弧段 */
      kind: 'arc';
      /** 圆心屏幕坐标 */
      center: Position;
      /** 圆弧半径（正有限数） */
      radius: number;
      /** 起始角度（度，屏幕 `0° = +x`，顺时针向 `+y`） */
      startAngle: number;
      /** 终止角度（度） */
      endAngle: number;
    }>;

/** 坐标轴基线布局 */
export type AxisBaselineLayout = Readonly<{
  /** 轴基线几何曲线 */
  curve: CoordinateCurve;
  /** 可选端点箭头样式（复用 Core `IRPathArrow` 值原子；仅支持箭头的坐标系产出） */
  arrow?: IRPathArrow;
}>;

/** 单个形状刻度标记的几何位姿 */
export type AxisTickShapePlacement = Readonly<{
  /** 刻度基点屏幕坐标 */
  point: Position;
  /** 指向刻度外侧的屏幕单位法向量 */
  normal: Vector2;
  /** 沿坐标轴方向的屏幕单位切向量 */
  tangent: Vector2;
}>;

/** 单个已排布的坐标轴文本项（供刻度标签与轴标题共享，同时服务溢出收敛与下沉） */
export type AxisTextLayout = Readonly<{
  /** 文本内容（复用 Core `IRTextBlock` 值原子） */
  text: IRTextBlock;
  /** 文本块中心屏幕坐标（与 Core 节点默认居中定位一致） */
  position: Position;
  /** 未旋转文本块逻辑尺寸（复用 Core `TextBlockMetrics`；由布局阶段测定，供溢出收敛直接复用） */
  size: TextBlockMetrics;
  /** 顺时针旋转角度（度）；省略表示 `0°` */
  rotate?: number;
  /** 文本块内水平对齐方式（复用 Core `NodeTextAlign` 值原子）；省略按 `'center'` 处理 */
  textAlign?: NodeTextAlign;
  /** 可选样式覆写（不含 `textAlign`，对齐统一由顶层 `textAlign` 表达）；省略时由下沉阶段从对应 `IRPlotAxisGuide` 部件继承 */
  style?: Omit<IRPlotGuideTextStyle, 'textAlign'>;
}>;

/** 单条坐标轴的纯领域几何布局结果（不含 Core Scope/Node/Path 与溯源字段） */
export type CoordinateAxisLayout = Readonly<{
  /** 坐标轴基线布局；关闭基线或无基线时省略 */
  baseline?: AxisBaselineLayout;
  /** 线段刻度集合（每项为 `[起点, 终点]` 屏幕坐标） */
  tickLines?: ReadonlyArray<readonly [Position, Position]>;
  /** 形状刻度位姿集合（由下沉阶段按 `guide.ticks.mark` 实例化） */
  tickShapes?: ReadonlyArray<AxisTickShapePlacement>;
  /** 已完成旋转、避让与边界处理的刻度标签布局列表 */
  tickLabels: ReadonlyArray<AxisTextLayout>;
  /** 已定位的坐标轴标题布局；未声明标题时省略 */
  title?: AxisTextLayout;
}>;

/** 坐标轴几何布局上下文（不含溯源等下沉期字段） */
export type CoordinateAxisLayoutContext = Readonly<{
  /** 待布局的坐标轴引导配置列表 */
  guides: ReadonlyArray<IRPlotAxisGuide>;
  /** 引导标签与标题使用的基础字号 */
  fontSize: number;
  /** 坐标轴标题与刻度标签之间的固定间距 */
  labelGap?: number;
  /** Core 文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
  /** 按角色覆盖的自定义刻度（如区间边界推导出的刻度） */
  axisTicksByRole?: Partial<Record<DimensionRole, TickSet>>;
  /**
   * 可选的角色视觉跨度范围覆盖
   * @description 显式给出的角色以该范围决定轴线跨度，未列角色或省略整个对象时沿用当前坐标系自身布局范围；刻度位置仍由当前映射比例尺决定
   */
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>;
}>;

/** 单条网格线的几何投影上下文 */
export type CoordinateGridLineContext = Readonly<{
  /** 网格线对应的坐标位置角色 */
  role: DimensionRole;
  /** 网格线在该角色输出空间中的投影坐标值 */
  coordinate: number;
  /**
   * 可选的角色视觉跨度范围覆盖
   * @description 显式给出的角色以该范围决定网格跨度，未列角色或省略整个对象时沿用当前坐标系自身布局范围
   */
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>;
}>;

/** 坐标系提供的空间引导几何能力（仅产出纯领域轴布局与网格曲线，不产出 Core IR） */
export type CoordinateGuideCapability = Readonly<{
  /**
   * 将坐标位置角色映射为轴/网格批量判重使用的规范角色名（可选）
   * @description 例如极坐标将 `x` / `y` 分别映射为 `angular` / `radial`；省略时直接使用原位置角色名
   */
  axisRoleName?: (role: DimensionRole) => string;
  /**
   * 按当前坐标系几何计算坐标轴布局（可选）
   * @description 须按 `context.guides` 原顺序返回等长数组，空轴保留 `null` 槽位；省略时回退通用曲轴布局
   */
  layoutAxes?: (context: CoordinateAxisLayoutContext) => Array<CoordinateAxisLayout | null>;
  /**
   * 将单条网格线投影为几何曲线（可选）
   * @description 省略（`undefined`）表示不支持网格，作者显式启用并派发到当前帧的 `guide.grid` 将 fail-loud；设为 `null` 表示该坐标系显式不绘制网格（如一维直线轴），在刻度解析前静默跳过；提供函数时返回 `null` 表示该位置无可绘网格线
   */
  projectGridLine?: ((context: CoordinateGridLineContext) => CoordinateCurve | null) | null;
}>;
```

### 2. 坐标系契约变更（归属 `@retikz/plot` `contract` 层）

- **`CoordinateFrame` 变更**（其余空间投影成员保持不变）：
  - 移除 `lowerAxis?: (context: CoordinateAxisLoweringContext) => Array<IRScope | null>`；
  - 移除 `lowerGrid?: (context: CoordinateGridLoweringContext) => Array<IRScope>`；
  - `CoordinateFrameOptions`（`createCoordinateFrame` 第四参数）同步移除 `lowerAxis` 与 `lowerGrid`。
- **`CoordinateResolution` 变更**：
  - 原类型 `{ frame: CoordinateFrame; plotArea: BoundsRect }` 变更为：

```ts
export type CoordinateResolution = {
  /** mark、位置调整与定位器共用的纯空间坐标帧 */
  frame: CoordinateFrame;
  /** 当前坐标系计算出的绘图区 */
  plotArea: BoundsRect;
  /** 可选的坐标系专属空间引导几何能力；省略时轴布局回退通用曲轴，显式网格按无网格能力报错 */
  guides?: CoordinateGuideCapability;
};
```

- **`CoordinateAxisReserveContext` 变更**：
  - 将 `axisLayers: ReadonlyArray<IRScope | null>` 替换为 `axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>`；
  - 移除 `fontSize` 与 `textMeasurer`（各文本项已自带 `size`、`position`、`rotate` 与 `textAlign`）；保留 `frame`、`plotArea`、`guides`、`width`、`height`。
- **移除的旧公开类型**：
  - 从 `contract` 与 `@retikz/plot` 包根移除 `CoordinateAxisLoweringContext` 与 `CoordinateGridLoweringContext`。

### 3. 图元通道与下沉契约收敛（归属 `@retikz/plot`）

- **`MarkChannels` 变更**（归属 `contract` 层，保持包根公开导出）：
  - 移除 `nodeDeliveries`、`pathDeliveries`、`nodeLabelDeliveries`、`pathLabelDeliveries`；
  - `text` 变更为 `ChannelValueResolver<IRTextBlock>`，`labelTexts` 变更为 `Readonly<Record<number, ChannelValueResolver<IRTextBlock>>>`；
  - 保留 `defaultColor`、`scopeStyle`、`values`、`descriptors`。
- **`ChannelDefinition` 与移除类型**：
  - `ChannelDefinition`（含 `deliver?: ChannelWriters<T>`）与 `ChannelDeliveryContext` 保持不变；
  - 移除 `ChannelDelivery<TTarget>` 及其包根公开导出。
- **内部下沉契约归位**（不影响包根公开导出）：
  - 原 `contract` 中的内部下沉辅助契约（节点几何转 `IRNode`、锚点下沉注册表、图元下沉上下文）移出 `contract`，归属 `pipeline` 内部；
  - `PlotLineageLowerResult` 归属 `pipeline` 层，继续从 `@retikz/plot` 包根原名导出。

## 行为、失败语义与兼容性

- **默认行为**：
  - 内置 `cartesian2D`、`cartesian1D`、`polar2D`、`polar1D` 的视觉渲染产物（轴线、刻度线、形状刻度、标签旋转/避让/边界收敛、轴标题、主次网格、圆弧与弦多边形、绘图区与多视图/分面/轨道布局）与现有行为保持等价，并修正两处历史细微行为：
    - `cartesian2D` 外层溢出收敛现按结构化 `CoordinateAxisLayout.tickLabels` 仅测量非原点轴的刻度标签，不再受与刻度标签同文的轴标题误影响，且收敛轮不重复调用 `textMeasurer`；
    - 网格 `includeDomain: true` 在各坐标系间统一读取当前映射比例尺 `frame.roleScales[role].range()` 的端点（遵循 ADR-006），而正交维度上的网格线与轴线跨度统一按 `roleRanges?.[role] ?? coordinateLayoutRange?.[role] ?? scale.range()` 决定。
  - 外层轴溢出收敛继续仅迭代 `resolve → layoutAxes → refineAxisReserve`，网格投影与发射仍仅在收敛稳定后执行一次。
  - 坐标轴布局与网格发射入口在调用 `layoutAxes` / `projectGridLine` 前，统一按 `guides.axisRoleName` 执行整批位置唯一性与角色合法性校验。
  - 未提供 `CoordinateResolution.guides` 或未提供 `guides.layoutAxes` 的自定义坐标系继续自动回退到通用曲轴布局；提供 `guides.projectGridLine` 的自定义坐标系自动复用统一的网格刻度解析、主次网格、重叠去重、样式、`includeDomain`、`bandPosition` 与溯源包装。
  - `cartesian1D` 显式提供返回 `null` 的 `projectGridLine`，保持“支持无网格静默跳过、不因主题或轴配置报错”的既有语义。
- **失败与诊断**：
  - 当 `CoordinateResolution.guides?.projectGridLine === undefined` 且作者显式启用并派发到当前帧的 `guide.grid` 时，继续 fail-loud 抛出 `RetikzPlotError`（主题默认网格不触发报错）。
  - 当 `guides.projectGridLine` 存在但 `frame.roleScales?.[role]` 缺失时：作者显式启用并派发到当前帧的 `guide.grid` fail-loud 抛出 `RetikzPlotError`，主题默认网格静默跳过。
  - `guides.layoutAxes` 返回长度与 `context.guides` 不一致时，应 fail-loud 抛出 `RetikzPlotError`，避免收敛轮或分面槽位静默错位。
  - 网格曲线返回非有限坐标点、`polyline` 顶点数不足 2、圆/弧半径非正或非有限，或 `arc` 起止角非有限时，跳过该条退化网格线，不产出非法 Core 路径。
  - 重复轴位置声明、非法维度、不支持的 `placement` / `crossing` / `line.arrow` / `ticks.endpoint` 及通道解析/投递异常，保持与既有相同的 fail-loud 与行级告警语义。
- **兼容性 / breaking**：
  - 属于 `@retikz/plot` `0.2.x` Alpha 阶段对扩展契约的破坏性收敛，直接移除旧契约，不保留兼容别名或双轨：
    - 移除公开类型 `CoordinateAxisLoweringContext`、`CoordinateGridLoweringContext`、`ChannelDelivery`；
    - `CoordinateFrame` 与 `CoordinateFrameOptions` 移除 `lowerAxis` 与 `lowerGrid`，由 `CoordinateResolution.guides`（`CoordinateGuideCapability`）替代；
    - `CoordinateAxisReserveContext` 的 `axisLayers` 变更为 `axisLayouts`，移除 `fontSize` 与 `textMeasurer`；
    - `MarkChannels` 移除 `nodeDeliveries`、`pathDeliveries`、`nodeLabelDeliveries`、`pathLabelDeliveries`；
    - `roleRanges` 移除“空对象 `{}` 与 `undefined` 语义不同”的旧约定，统一为显式角色覆写、未列角色回退布局范围。
- **React / Vanilla 等价性**：
  - 本决策不修改 `IRPlot` Schema 与 authoring 输入形态，`@retikz/plot-react`、`@retikz/plot-vanilla`、`@retikz/chart` 与 JSON IR 仍经同一 `definitions.coordinates` 与 `definitions.channels` 运行时入口透传自定义定义，三端天然等价，无需在 adapter 层新增差异逻辑。
