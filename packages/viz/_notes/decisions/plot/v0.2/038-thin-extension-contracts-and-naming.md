---
description: 瘦身 @retikz/plot 的 Channel、Coordinate、Position Adjustment 与 Scale 扩展契约，确立只读 PositionScale 与薄 contract/providers 边界并治理非 resolve 层命名
keywords: ChannelDefinition、ChannelBindingContext、CoordinateDefinition、CoordinateLayout、PositionAdjustmentDefinition、PositionScale、Plot、扩展契约、命名治理
---

# ADR-038：Plot 扩展契约瘦身与命名治理

- 状态：Accepted
- 决策日期：2026-12-25
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标语法设计](../../../architecture/plot-design.md)、[ADR-032](./032-scale-reverse.md)、[ADR-033](./033-channel-data-diagnostics-and-fallback.md)、[ADR-034](./034-coordinate-contract-decoupling.md)、[ADR-035](./035-plot-lowering-contract-decoupling.md)、[ADR-036](./036-unified-coordinate-curve-projection.md)、[ADR-037](./037-plot-geometry-layer-and-core-boundary.md)
- 修订：[ADR-032](./032-scale-reverse.md) 的 `PositionScale.setRange` 可变接口、[ADR-033](./033-channel-data-diagnostics-and-fallback.md) 的通道诊断归属，以及 [ADR-034](./034-coordinate-contract-decoupling.md) 与 [ADR-035](./035-plot-lowering-contract-decoupling.md) 的坐标系、视觉通道与位置调整扩展契约
- 后续瘦身（2026-12-28）：移除 `CoordinateRolePolicy` 与 `CoordinateDefinition.rolePolicies`，将路径闭合基线归属收回 `resolve/coordinate`（按 `roles[1]` 判定），范围默认方向由屏幕轴推导（`'y'` 递减、其余递增），仅保留屏幕正交轴映射为 `CoordinateDomainPaddingCapability.screenAxes`。

## 背景与目标

[ADR-037](./037-plot-geometry-layer-and-core-boundary.md) 已将纯领域几何算法迁出至 `geometry` 层并收口了部分 Core 运行时依赖，但 `@retikz/plot` 的 `contract` 与 `providers` 仍存在三类未根治的控制反转（IoC）与职责倒置问题：

1. **上层 `resolve` 未收口公共编排，导致 `contract` 上下文与 `providers` 双向膨胀**：
   - 视觉通道扩展（`ChannelDefinition.resolve`）被迫接收完整 `IRPlot`、底层比例尺解析回调与诊断上报器；每个通道都需自行查表、推断字段类型、校验未知比例尺并重复上报行级告警，且内置与自定义通道的诊断路径割裂、标签通道被迫使用静音上下文补丁。
   - 坐标系扩展（`CoordinateDefinition.resolve`）被迫自行编排角色值收集、基线兼容检查、比例尺构造、显式连续范围保留、`reverse` 与 `roleRangeOverrides` 原地写回（依赖 `PositionScale.setRange`），以及每根轴的刻度求解与抽样；每个自定义坐标系都需要重复书写大量比例尺样板代码，且内置实现存在按坐标系名称字符串分叉的硬编码。
   - 位置调整扩展（`PositionAdjustmentDefinition`）的 `containment.measure` 与 `initialize` 割裂声明，且运行期存在按内置实现身份分叉的防御性冻结路径。
   - 颜色比例尺解析通过内置位置策略表白名单拦截，未对内置与自定义比例尺采用统一能力准入规则。
2. **`contract` 与 `providers` 残留直接 `@retikz/core` 运行时耦合**：视觉通道的叶子值校验与样式合并、坐标轴默认侧判重、以及连接图元路径步长槽位分析仍直接依赖 Core 运行时符号。
3. **非 `resolve` 层普遍存在 `resolveXxx` 命名漂移**：扩展作者契约（`Definition.resolve`）与大量非确定化层内部函数均以 `resolve` 命名，模糊了“能力定义 / 纯计算”与“`resolve` 领域确定化层”的语义边界。

本决策的目标是将 `contract` 与 `providers` 收敛为薄协议与薄适配层，使 `resolve` 成为唯一的数据、比例尺、默认值与诊断确定化层，彻底消除 `shared` / `contract` / `providers` 对 `@retikz/core` 的直接运行时依赖，并确立全包一致的命名边界。

## 核心决策

### 1. Channel 契约：窄化 `bind(ChannelBindingContext)`、四阶段校验边界、单源诊断与宿主样式注入

- **窄化绑定上下文**：将 `ChannelDefinition.resolve` 重构为 `bind(context: ChannelBindingContext) => ChannelResolution<T> | undefined`，`ChannelResolution.resolver` 更名为 `evaluate`，`ChannelValueResolver` 更名为 `ChannelValueEvaluator`，从公开 `contract/` 扩展面移除旧 `ChannelDefinitionResolveContext`、`ChannelScaleMappingContext`、`ChannelScaleResolveContext`（后两项保留为 `resolve/scale` 内部契约服务通道到比例尺解析）及过时的 `createMarkValueResolver` / `MarkValueResolution` / `MarkValueResolverOptions`。`ChannelBindingContext` 移除完整 `IRPlot`、底层解析回调与诊断上报权限，同时刻意保留当前作用域的 `dataView`（行集与字段模型）以支持需要全列统计或训练样本的自定义与内置通道。
- **四阶段校验与映射契约**：`resolve` 层在进入 `bind` 前统一完成字段解包、已知字段类型与排序查询、具名 `scale` 查表与未知 scale fail-loud 校验，并通过 `context.mapping` 提供统一映射能力（`numeric`、`paint`、`direct`、`attribute`、`categoryDomain`、`requireColorInterpolator`、`palette`）。严格区分四个校验时机：
  1. **绑定与配置阶段**：未知 scale（标签通道须位于带 `label[index]` 位置的异常包装内）、`direct` 绑定 scale、字段测量类型冲突、`numeric` 静态 `mapping.range` 有限性与 `validateValue` 校验、`paint` 颜色值域校验、`shape` 形状名称值域校验均在绑定阶段 fail-loud。
  2. **训练值提取阶段**：默认从 `dataView.rows` 提取标量样本，`attribute` 支持显式覆盖训练值、比例尺操作、字段类型、默认范围与自定义颜色插值器表。
  3. **原始输入校验阶段**：`numeric` 的 `validateInput` 在比例尺映射前拦截非法原始有限数值（如负 `size`），返回 `undefined` 交由外层行级诊断归类。
  4. **逐行输出校验阶段**：`numeric` 的 `validateValue` 同时约束静态 `range` 与逐行输出；仅需逐行过滤而不拒绝静态范围的通道（如 `label.font.size > 0` 与 `label.font.weight` 叶子校验）在 `bind` 返回的 `evaluate` 包装层完成逐行收窄。彻底删除按通道名字符串推断非负或 `[0, 1]` 的硬编码。
- **诊断唯一所有权与文本回退顺序**：
  - 所有视觉通道（内置与自定义、图元与标签）的逐行缺测/非法诊断均由 `resolve` 层单一外层包装器负责；调用 `resolution.evaluate(row)` 时保留对象接收者（允许方法内读取 `this.descriptor`），通道未被实际消费时不求值也不告警，既有诊断收集器的静音、行游标、去重与标签异常包装（绑定失败与交付失败保留原位置与 `cause`）保持不变。
  - 内置文本通道（`point.text` 与 `label[i].text`）在绑定字段缺测或非法时，先上报行级诊断，再回退到固定 `fixedText`（即允许“上报字段失败诊断后仍回退固定文本”）。
- **标签写回事务与宿主样式注入**：所有标签通道投递统一执行草稿隔离与完整属性提交（支持属性增改与删除，抛错不污染原对象），不再按内置/自定义身份分流。`ChannelDeliveryContext` 注入 `mergeGraphicStyle`（由下沉层传入 Core 权威实现），叶子值解析由 Plot Schema 层提供，`providers` 层实现零直接 `@retikz/core` 运行时导入。

### 2. Coordinate 契约：只读 `PositionScale`、`rolePolicies`、两段布局与完整引导闭环

- **只读 `PositionScale`**：从公开 `PositionScale` 移除可变方法 `setRange`。范围重建（显式连续 `scale.range` 保留、`reverse`、`roleRangeOverrides` 与 `domainPadding` / placement 约束）全部由 `resolve` 层内部以不可变方式完成；每次收敛产出的 `CoordinateFrame.roleScales` 与引导/调整上下文均持有该轮独立的只读快照，后续轮次或共享留白更新不得原地修改既有帧。
- **声明式角色策略 `rolePolicies`**：`CoordinateDefinition` 通过静态表或基于 `operation` 的纯函数为角色声明 `CoordinateRolePolicy`：
  - 未声明字段或自定义坐标默认 `{ includePathBaseline: false, screenAxis: undefined, rangeDirection: 'increasing' }`；
  - 四个内置坐标系策略表：
    - `cartesian2D`：`x -> { includePathBaseline: false, screenAxis: 'x', rangeDirection: 'increasing' }`，`y -> { includePathBaseline: true, screenAxis: 'y', rangeDirection: 'decreasing' }`；
    - `cartesian1D`：`x -> { includePathBaseline: false, screenAxis: 'x', rangeDirection: 'increasing' }`（全方向保持既有 `x` 轴向留白语义）；
    - `polar2D`：`x -> { includePathBaseline: false, rangeDirection: 'increasing' }`，`y -> { includePathBaseline: true, rangeDirection: 'increasing' }`；
    - `polar1D`：`x -> { includePathBaseline: false, rangeDirection: 'increasing' }`。
  - 优先级规则：显式数值 `scale.range` 的方向优先于 `rangeDirection`，随后由 `scale.reverse === true` 翻转一次；`includePathBaseline === true` 同时触发路径基线入域与非线值轴基线兼容检查；单值连续区间图元的零基线独立保留。
- **初始范围、布局与空间帧分离时序**：
  - `initialRanges?(operation, size) => Readonly<Partial<Record<DimensionRole, NumericRange | null>>>`（可选）：
    - 返回 `NumericRange` 表示该角色在布局前即具备确定初始范围，上游在构建预备比例尺时即应用该范围并立即叠加对应 `roleRangeOverrides`（如 `polar2D` 与 `polar1D` 的角向 `x`）；
    - 返回 `null` 表示该角色比例尺延迟至 `layout` 返回实际范围后再构造（如 `polar2D` 的径向 `y` 依赖 `layout.outerRadius`，严禁用占位范围提前构造导致 `domainPadding` 误报）；
    - 省略 `initialRanges` 或省略某角色时，由上游按默认画布跨度构建预备比例尺且**不在 `layout` 前叠加 `roleRangeOverrides`**：单角色坐标系默认 `[0, Math.max(width, height)]`，多角色坐标系默认 `x -> [0, width]`、`y -> [height, 0]`、其余角色 `[0, Math.max(width, height)]`。
  - `layout(operation, context: CoordinateLayoutContext) => TLayout`（`TLayout extends CoordinateLayout`）：保留独立的 `margin?: Partial<BoundsInsets>` 与 `reserve: BoundsInsets`，接收预备只读比例尺与逐轴 `axes: ReadonlyArray<InputAxisLayout>`（每条轴同时携带未抽样 `candidateTicks` 与经 `density` 抽样的 `visibleTicks`，仅在存在对应轴引导时计算，严禁对无轴角色无条件调用 `scale.ticks()`），返回 `plotArea`、各角色未反转逻辑布局范围 `ranges` 及坐标系私有布局字段。
  - 最终比例尺构造：对每个角色依据 `layout.ranges[role]`（省略时回退预备范围）重建不可变逻辑比例尺（保留显式连续 `scale.range`，应用一次 `reverse`），记录施加 `roleRangeOverrides` 前的 `logicalRanges[role]`；若存在 `roleRangeOverrides[role]`，再以之构建独立的最终映射比例尺。若角色范围发生变化，针对最新最终比例尺刷新逐轴 `axes` 的 `candidateTicks` 与 `visibleTicks`。
  - `createFrame(operation, layout: TLayout, context: CoordinateFrameContext) => CoordinateFrame`：接收 `plotArea`、最终 `scales`、`logicalRanges`、`continuities`、逐轴 `axes`（极坐标按首条角向轴的完整 `candidateTicks` 构筑骨架，无角向轴时再回退 `collectedAxisTicksByRole.x ?? scales.x?.ticks()`）与领域收集的 `collectedAxisTicksByRole`，纯构造并返回 `CoordinateFrame`。
  - `guides?: CoordinateGuideDefinition<TOperation, TLayout>`：静态声明在 `CoordinateDefinition` 上。`layoutAxes` 接收预解析逐轴 `axes` 与 `logicalRanges` 的 `CoordinateAxisLayoutContext`；`projectGridLine` 接收含 `logicalRanges` 的 `CoordinateGridProjectionContext`。`resolve` 层将其绑定为 `CoordinateResolution.guides`（`CoordinateGuideCapability`）并随结果一同输出 `logicalRanges`，供多视图与分面补算轴、网格复用，完整保留 [ADR-036](./036-unified-coordinate-curve-projection.md) 的四级网格优先级与极简 `projectRoles` 降级矩阵。
- **完整逆变擦除与移除帧污染**：`AnyCoordinateDefinition` 同步擦除 `TOperation` 与 `TLayout` 逆变位；投影参数校验与伴生单元投影通道映射不再附着于运行时 `CoordinateFrame`，而是作为独立解析元数据由 `resolve` 层向下传递。`CoordinateDefinition.schema`、`roles`、`scaleBinding`、`readCoordinateScaleNames`、`bindCoordinateScaleNames` 保持稳定以支持上层零开销元数据消费。

### 3. Position Adjustment 契约：`bind → { measure?, adjust }` 与延迟角色推断

- 将 `RolePositionAdjustmentDefinition` 与 `ScreenPositionAdjustmentDefinition` 的 `containment` 与 `initialize` 统一替换为 `bind(operation, context: PositionAdjustmentBindContext)`：
  - `bind` 仅接收稳定上下文 `{ roles }`，负责默认值确定化及显式 `role` 合法性与成员检查；返回 `BoundRolePositionAdjustment`（`{ measure?, adjust }`，存在 `measure` 即声明参与 containment 收敛）或 `BoundScreenPositionAdjustment`（`{ adjust }`）。
  - 依赖动态 `roleScales` 的行为（显式角色是否存在于 `roleScales`、省略 `role` 时按 `step > 0` 推断唯一离散角色、ratio span 按当轮 `step` 计算）均延迟至 `measure` 与 `adjust` 调用期执行；`adjust` 每次执行重新按确定性种子初始化伪随机序列（`null` 槽位维持相同随机消费顺序）。
  - `measure` 接收原始映射目标与当轮 `roleScales`；`adjust` 在同空间多调整串行执行时依次接收前序输出目标与当轮 `roleScales`。三阶段异常分别按 binding / containment / `${space}-space position adjustment` 包装并保留 `RetikzPlotError` 直接透传与 `cause`。
- 保留 `JitterPositionAdjustmentSchema` 字段可选，不增加 Schema `.default()`；移除执行管线中按内置 `jitter` 身份分叉的防御性复制/冻结逻辑，所有内置与自定义调整遵守统一的调用方输入稳定性契约。

### 4. Scale 独立能力准入与下层零 Core 运行时收口

- **独立能力准入与错误优先级**：
  - 位置通道准入由 `resolvePositionScalePolicy(type, context) !== undefined` 统一判定（内置与自定义共用），并要求提供数值 `range` 与范围重建能力。
  - 颜色通道准入移除基于内置位置策略表的白名单拦截，统一按固定错误优先级执行：（1）比例尺类型已注册 →（2）`definition.isFieldCompatible(fieldType)` 字段兼容 →（3）底层数学比例尺解析 →（4）颜色值域与输出校验：要求 `mapping.range.length > 0`（拒绝空值域）且全部值域元素满足 `@retikz/core` `CssColorSchema` 契约（非空字符串颜色值），逐行非 `undefined` 映射结果同样满足非空字符串颜色契约，不满足时统一抛出 `is not a color scale`。
- **零 Core 运行时边界**：`shared`、`contract` 与 `providers` 全部禁止直接静态导入 `@retikz/core` 运行时值（仅 `ChannelWriters` 宿主投递协议保留 Core 场景树 `import type` 例外）。

### 5. 命名治理边界与收窄的公开破坏面

- **保留不改的用户侧公开 API**：`PlotLocator.resolve`、`PlotLineageLocator.resolve`、`PlotsLoweringOptions.resolveLabel`、`LabelResolver`、`PlotsLoweringOptions.resolveField`、`PlotThemeDefinition.resolve` 以及五项 `resolve*Registry` 合并函数保持名称不变。
- **确定化归位与下层命名收口**：`resolveLabelText` 与 `LabelResolveOptions` 归属由 `providers` 迁入 `resolve`（保持包根导出签名不变）；`shared`、`schemas`、`contract`、`geometry`、`providers` 内除 `resolve*Registry` 外的函数统一采用规范非 `resolve` 动词，禁止在非 `resolve` 下层新增 `resolve*` 命名。

## 公开契约与跨层变更清单

### `@retikz/plot` 公开契约变更

#### Channel（归属 `contract/channel` 与 `resolve/channel`）

- **新增导出类型**：
  - `DefaultChannelScale<TScale extends IRPlotScaleOperation = IRPlotScaleOperation>`: `TScale extends IRPlotScaleOperation ? Omit<TScale, 'name'> : never`
  - `NumericChannelOptions`: `Readonly<{ range?: NumericRange; defaultScale?: DefaultChannelScale; clamp?: boolean; integer?: boolean; validateInput?: (raw: number) => boolean; validateValue?: (value: number) => boolean }>`（比例尺优先级：`ctx.scale` > `defaultScale` > `range` 合成线性比例尺；内置连续比例尺应用 `operation.clamp ?? options.clamp`；`validateValue` 同时校验静态 `mapping.range` 与逐行输出；`validateInput` 仅在映射前过滤非法原始有限数值）
  - `PaintChannelOptions`: `Readonly<{ requireScaleForContinuous?: boolean }>`（`requireScaleForContinuous` 缺省 `true`）
  - `DirectChannelOptions<T>`: `Readonly<{ expectedFieldType?: FieldMeasurementType; parse: (value: unknown) => T | undefined }>`（绑定 `ctx.scale` 或已知 `fieldType` 与 `expectedFieldType` 冲突时 fail-loud）
  - `AttributeMappingOptions`: `Readonly<{ operation?: IRPlotScaleOperation; values?: ReadonlyArray<IRDataScalarValue>; fieldType?: FieldMeasurementType; defaultRange?: ReadonlyArray<string> | ReadonlyArray<number>; interpolators?: ReadonlyMap<string, (fraction: number) => string> }>`（`operation` 省略时取 `ctx.scale`，两者皆无则 fail-loud；`values` 省略时从 `dataView.rows` 提取标量；`fieldType` 省略时取 `ctx.fieldType`）
  - `ChannelMappingCapabilities`: `Readonly<{ numeric: (options?: NumericChannelOptions) => ChannelResolution<number>; paint: (options?: PaintChannelOptions) => ChannelResolution<IRPaintValue>; direct: <T>(options: DirectChannelOptions<T>) => ChannelResolution<T>; attribute: (options?: AttributeMappingOptions) => ScaleResolution; categoryDomain: (values?: ReadonlyArray<unknown>, order?: NonNullable<IRDataFieldDefinition['order']>) => ReadonlyArray<string | number>; requireColorInterpolator: (schemeName: string) => (t: number) => string; palette: Readonly<IRPlotPaletteResolution> | undefined }>`
  - `ChannelBindingContext`: `Readonly<{ channel: string; target: ChannelTarget; mark: IRPlotMark; field: string; fieldType?: FieldMeasurementType; fieldOrder?: NonNullable<IRDataFieldDefinition['order']>; scale?: IRPlotScaleOperation; dataView: DataView; read: (row: DataRecord) => unknown; inferFieldType: () => FieldMeasurementType | undefined; mapping: ChannelMappingCapabilities }>`
  - `ChannelValueEvaluator<T extends JsonValue = JsonValue>`: `(row: DataRecord) => T | undefined`
- **变更导出类型**：
  - `ChannelDefinition<T extends JsonValue = JsonValue>`: `resolve(context, binding, target, mark)` 替换为 `bind: (context: ChannelBindingContext) => ChannelResolution<T> | undefined`
  - `AnyChannelDefinition`: 同步更新为 `bind`
  - `ChannelResolution<T>`: `resolver` 更名为 `evaluate: (row: DataRecord) => T | undefined`
  - `ChannelDeliveryContext`: 新增 `mergeGraphicStyle: (base: IRGraphicStyle | undefined, patch: IRGraphicStyle) => IRGraphicStyle`
  - `MarkChannels`: `text`、`labelTexts`、`values` 成员类型更新为 `ChannelValueEvaluator`
- **移除导出**：`ChannelDefinitionResolveContext`、`ChannelValueResolver`、`ChannelScaleMappingContext`、`ChannelScaleResolveContext`、`createMarkValueResolver`、`MarkValueResolution`、`MarkValueResolverOptions`
- **归属迁移（导出签名不变）**：`resolveLabelText`、`LabelResolveOptions` 归属由 `providers` 迁至 `resolve`。

#### Scale（归属 `contract/scale`）

- **变更导出类型**：
  - `PositionScale`: 移除 `setRange: (range: NumericRange) => void`，仅保留只读成员 `coordinate`、`domain`、`bandwidth`、`step`、`continuity`、`ticks`、`tickKind`、`range`。

#### Coordinate & Guide（归属 `contract/coordinate` 与 `contract/guide`）

- **新增导出类型**：
  - `CoordinateRolePolicy`: `Readonly<{ includePathBaseline?: boolean; screenAxis?: 'x' | 'y'; rangeDirection?: 'increasing' | 'decreasing' }>`
  - `CoordinateLayout`: `Readonly<{ plotArea: BoundsRect; ranges: Readonly<Partial<Record<DimensionRole, NumericRange>>> }>`
  - `InputAxisLayout`: `Readonly<{ guide: IRPlotAxisGuide; candidateTicks: TickSet; visibleTicks: TickSet }>`
  - `CoordinateLayoutContext`: `Readonly<{ size: Readonly<{ width: number; height: number }>; fontSize: number; margin?: Partial<BoundsInsets>; reserve: BoundsInsets; plotAreaOverride?: BoundsRect; roles: Readonly<Partial<Record<DimensionRole, Readonly<{ continuity: PositionScaleContinuity; scale: PositionScale }>>>>; axes: ReadonlyArray<InputAxisLayout>; textMeasurer: TextBlockMeasurer }>`
  - `CoordinateFrameContext`: `Readonly<{ plotArea: BoundsRect; scales: Readonly<Partial<Record<DimensionRole, PositionScale>>>; logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>; continuities: Readonly<Partial<Record<DimensionRole, PositionScaleContinuity>>>; axes: ReadonlyArray<InputAxisLayout>; collectedAxisTicksByRole: Readonly<Partial<Record<DimensionRole, TickSet>>> }>`
  - `CoordinateGridProjectionContext`: `CoordinateGridLineContext & Readonly<{ logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>> }>`
  - `CoordinateGuideDefinition<TOperation extends IRPlotCoordinateOperation = IRPlotCoordinateOperation, TLayout extends CoordinateLayout = CoordinateLayout>`: `Readonly<{ axisRoleName?: (role: DimensionRole) => string; layoutAxes?: (operation: TOperation, frame: CoordinateFrame, layout: TLayout, context: CoordinateAxisLayoutContext) => Array<CoordinateAxisLayout | null>; projectGridLine?: ((operation: TOperation, frame: CoordinateFrame, layout: TLayout, context: CoordinateGridProjectionContext) => ReadonlyArray<PathCommand> | null) | null }>`
- **变更导出类型与函数**：
  - `CoordinateDefinition<TOperation extends IRPlotCoordinateOperation = IRPlotCoordinateOperation, TLayout extends CoordinateLayout = CoordinateLayout, TType extends string = TOperation['type']>`: 移除 `resolve`；新增 `rolePolicies?: Partial<Record<DimensionRole, CoordinateRolePolicy>> | ((operation: TOperation) => Partial<Record<DimensionRole, CoordinateRolePolicy>>)`、`initialRanges?: (operation: TOperation, size: Readonly<{ width: number; height: number }>) => Readonly<Partial<Record<DimensionRole, NumericRange | null>>>`、`layout: (operation: TOperation, context: CoordinateLayoutContext) => TLayout`、`createFrame: (operation: TOperation, layout: TLayout, context: CoordinateFrameContext) => CoordinateFrame`、`guides?: CoordinateGuideDefinition<TOperation, TLayout>`；保留 `type`、`schema`、`roles`、`scaleBinding?`、`domainPadding?`、`projectionSchemas?`、`channels?`、`cellProjectionChannels?`、`maxAxisReservePasses?`、`refineAxisReserve?`
  - `AnyCoordinateDefinition`: 擦除 `TOperation` 与 `TLayout` 在 `rolePolicies`、`initialRanges`、`layout`、`createFrame`、`guides`、`scaleBinding`、`refineAxisReserve` 上的逆变参数
  - `defineCoordinate`: `<const TType extends string, TOperation extends IRPlotCoordinateOperation & { type: NoInfer<TType> }, TLayout extends CoordinateLayout = CoordinateLayout>(definition: CoordinateDefinition<TOperation, TLayout, TType>) => CoordinateDefinition<TOperation, TLayout, TType>`
  - `CoordinateResolution`: 新增 `logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>`
  - `CoordinateAxisLayoutContext`: 将 `guides` 与 `axisTicksByRole` 替换为 `axes: ReadonlyArray<InputAxisLayout>` 与 `logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>`（保留 `fontSize`、`labelGap?`、`textMeasurer`、`roleRanges?`）
- **移除导出**：`CoordinateDefinitionResolveContext`

#### Position Adjustment（归属 `contract/adjustment`）

- **新增导出类型**：
  - `PositionAdjustmentBindContext`: `Readonly<{ roles: ReadonlyArray<DimensionRole> }>`
  - `RoleAdjustmentMeasureContext`: `Readonly<{ roles: ReadonlyArray<DimensionRole>; roleScales: Readonly<Partial<Record<DimensionRole, PositionScale>>>; targets: ReadonlyArray<MappedMarkAdjustmentTarget>; width: number; height: number }>`
  - `RoleAdjustmentExecutionContext`: 同 `RoleAdjustmentMeasureContext`
  - `ScreenAdjustmentExecutionContext`: `Readonly<{ roles: ReadonlyArray<DimensionRole>; targets: ReadonlyArray<ProjectedMarkAdjustmentTarget>; channels: MarkChannels; width: number; height: number }>`
  - `BoundRolePositionAdjustment`: `Readonly<{ measure?: (context: RoleAdjustmentMeasureContext) => RolePositionAdjustmentEnvelope; adjust: (context: RoleAdjustmentExecutionContext) => ReadonlyArray<RolePositionAdjustmentResultTarget> }>`
  - `BoundScreenPositionAdjustment`: `Readonly<{ adjust: (context: ScreenAdjustmentExecutionContext) => ReadonlyArray<ScreenPositionAdjustmentResultTarget> }>`
- **变更导出类型**：
  - `RolePositionAdjustmentDefinition<TOperation, TKind>`: 移除 `containment` 与 `initialize`，替换为 `bind: (operation: TOperation, context: PositionAdjustmentBindContext) => BoundRolePositionAdjustment`
  - `ScreenPositionAdjustmentDefinition<TOperation, TKind>`: 移除 `initialize`，替换为 `bind: (operation: TOperation, context: PositionAdjustmentBindContext) => BoundScreenPositionAdjustment`
  - `AnyPositionAdjustmentDefinition`: 同步更新为 `bind`
- **移除导出**：`RolePositionAdjustmentContext`、`ScreenPositionAdjustmentContext`

## 用户可观察行为、默认值、失败语义与兼容性

- **持久化 IR 与既有渲染零破坏**：全部 `IRPlot` Schema、内置坐标系/通道/位置调整/比例尺行为、默认留白与收敛轮数、多视图/分面/轨道语义、图例与定位器输出均保持 100% 等价。
- **失败语义保持与增强**：
  - 未知具名通道比例尺在进入 `ChannelDefinition.bind` 前 fail-loud（标签通道保留 `label[index]` 位置包装）；未消费通道不触发求值与告警；文本字段失败先上报诊断再回退固定文本；
  - 颜色比例尺按「已注册 → 字段兼容 → 数学解析 → 非空值域且满足 Core `CssColorSchema` 契约」顺序判定并 fail-loud；
  - 坐标轴非法维度、重复放置、缺失网格能力、非法 `maxAxisReservePasses`、位置调整缺键/改序/篡改 `null` 或非有限值及省略角色无法唯一推断均 fail-loud；
  - 位置调整调用方须保证输入目标与角色尺度在单次调用期间不被原地篡改，内部不再按内置身份分支复制冻结。
- **React / Vanilla 适配说明**：`@retikz/plot-react` 与 `@retikz/plot-vanilla` 不定义独立的扩展注册 DSL，统一透传 `@retikz/plot` 的 `definitions.*`；两套适配包均复用同一套新契约，同步更新对应测试与文档示例。
- **兼容性策略**：当前处于 `0.2.0-alpha` 阶段，直接替换上述扩展作者契约并删除旧接口与旧导出，不保留向后兼容别名、双轨回调或回退分支。
