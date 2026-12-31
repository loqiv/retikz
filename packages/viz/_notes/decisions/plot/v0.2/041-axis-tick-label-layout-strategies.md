---
description: 移除 AxisTickLabelLayoutDescriptor，将坐标轴刻度标签避让策略收口至 Schema 有序策略链并统一贴轴近轴端点定位与 OBB 几何语义
keywords: AxisGeometry、AxisTickLabelLayoutSchema、AxisTickLabelAvoidKind、AxisTickLabelPlacementContext、CoordinateLayoutContext、刻度标签、OBB、Plot
---

# ADR-041：坐标轴刻度标签布局契约纯化与可扩展避让策略

- 状态：Accepted
- 决策日期：2026-12-30
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标语法设计](../../../architecture/plot-design.md)、[轴、网格与刻度布局](../settled/guide-axes.md)、[ADR-031](./031-cartesian-1d-direction-and-axis-text-orientation.md)、[ADR-038](./038-thin-extension-contracts-and-naming.md)
- 修订：
  - 修订 [ADR-031](./031-cartesian-1d-direction-and-axis-text-orientation.md)：显式 `tickLabels.rotate` 与 `tickLabels.orientation` 继续优先于自动旋转，但在 `layout` 升级为有序策略链后，仅跳过链中的 `rotate` 策略，其余避让与边界策略仍可正常执行；
  - 修订 [ADR-038](./038-thin-extension-contracts-and-naming.md)：在 `CoordinateLayoutContext` 新增可选 `roleRanges`，使首段留白/半径试算与最终轴投影共享同一有效 Guide 范围；
  - 修订 [轴、网格与刻度布局](../settled/guide-axes.md)：确立坐标无关的统一贴轴近轴端点对齐、旋转矩形碰撞检测、开放直线轴切向边界收敛与闭合轴首尾拓扑语义。

## 背景与目标

当前 `@retikz/plot` 的坐标轴刻度标签布局在坐标系契约与持久化 IR Schema 两端均遗留了历史耦合问题：

1. **坐标系契约泄露排版策略与内置白名单**：`AxisGeometry` 通过 `tickLabelDescriptor?: AxisTickLabelLayoutDescriptor` 承载 5 个耦合旧实现细节的字段——`mode: 'cartesian-x' | 'cartesian-y' | 'generic'` 将内置坐标系名称写死进公开契约；`axis: 'x' | 'y' | 'both'` 与 `axisRange` 绑死屏幕正交轴且与 `AxisGeometry.endpoints` 冗余，导致倾斜直线轴与极坐标径向轴无法执行边界收敛；`rotationAlign`（`'endpoint'` / `'auto-support'`）与 `preRotateLabelSupport` 是针对 2D/1D 轴分别演进产生的三套旋转法向补偿补丁，其中 2D 笛卡尔轴存在叠加推算未旋转半尺寸与旋转半尺寸的双算偏移缺陷，而极坐标与自定义轴省略该配置后在显式旋转时会发生文字穿轴。
2. **旋转定位、碰撞与自动留白几何不统一**：斜向旋转（如 `-30°`、`-45°`、`-60°`）仅按文本框中心对齐刻度，视觉上标签近轴端偏离刻度线；碰撞判定采用旋转后轴对齐外接矩形（AABB），对斜向长标签过于保守；2D 笛卡尔左/右 Y 轴缺少按法向推导的默认贴轴 `textAlign`；笛卡尔首轮静态预留与极坐标未旋转静态半径估算会在避让策略生效前过早拒收小画布或与最终字形外延脱节，且首段 `CoordinateLayoutContext` 缺少 `roleRanges` 导致裁弧覆盖前后试算不一致。
3. **用户侧 `tickLabels.layout` 难以承接多种避让策略与跨来源重置**：当前平铺字段 `{ rotate?, hide?, bounds?, sampleSize? }` 将 `sampleSize` 错挂顶层，无法自然表达单选错行（`stagger`）或槽宽省略/折行（`ellipsis` / `wrap`）与有序级联兜底，也缺少在主题关闭或覆盖后显式恢复几何默认并跨合并分组保持结合律的语义值。

**目标**：彻底剥离 `AxisGeometry` 中的排版策略描述，以三态互斥类型仅表达客观几何与拓扑事实；在首段布局上下文透传有效 `roleRanges`；建立坐标无关的统一近轴端点对齐、2D 旋转矩形（OBB）碰撞与单调自动留白收敛语义；将刻度标签避让与边界策略全部收口到持久化 IR Schema，以五类扁平封闭策略内置支持单选与有序级联，并支持通过 `'auto'` 实现严格结合律的跨来源重置。

## 核心决策

### 1. 纯化 `AxisGeometry`（三态互斥几何拓扑）与补齐首段 `roleRanges`

- **移除策略描述符**：删除公开类型 `AxisTickLabelLayoutDescriptor` 及 `AxisGeometry.tickLabelDescriptor`。坐标系提供方不再声明默认旋转模式、碰撞屏幕轴向、屏幕边界范围或旋转补偿补丁。
- **三态互斥几何拓扑**：`AxisGeometry` 拆为三个互斥拓扑分支，静态杜绝矛盾组合：
  1. **闭合周期轴**：`{ closed: true; straight?: never; endpoints?: never }` — 启用闭环首尾相邻与环回碰撞语义，跳过箭头端点避让、直线 `bounds` 收敛与默认自动旋转。
  2. **开放直线轴**：`{ closed?: false; straight: true; endpoints: readonly [negative: Position, positive: Position] }` — 明确声明该开放轴沿 `endpoints` 严格为直线段；当且仅当 `endpoints` 非退化（$L = \|\mathbf{p}_+ - \mathbf{p}_-\| > 10^{-9}$，弦单位向量 $\mathbf{u} = (\mathbf{p}_+ - \mathbf{p}_-) / L$）时，启用沿弦切向 `bounds` 收敛，并在 $|\mathbf{u}_x| > |\mathbf{u}_y|$ 时自动获得含 `rotate` 的默认避让链；同时支持箭头端点避让。
  3. **开放曲线 / 通用轴**：`{ closed?: false; straight?: false; endpoints?: readonly [negative: Position, positive: Position] }` — 若提供 `endpoints`，**仅用于**端点箭头刻度避让；无论采样点局部切向如何，严格跳过直线弦 `bounds` 与默认自动旋转（零有限采样启发式误判）。
  - **内置与缺省投影拓扑映射**：
    - `cartesian2D`、`cartesian1D` 与 `polar` 径向轴归属开放直线轴分支（`straight: true` + `endpoints`）。
    - `polar` 角向轴（`polar1D` / `polar2D`）：基于施加 `roleRanges` 后的有效角跨度，当且仅当跨度非零（`|endAngle - startAngle| > DEFAULT_EPSILON`）且起止方向重合时返回 `{ closed: true }`（例如 `0° → 360°` 为闭合，`0° → 450°` 起止差 `90°` 或被 `roleRanges` 裁成开弧时返回开放曲线分支）。
    - 通用缺省曲轴：基于有效投影跨度，当且仅当该角色声明 `cyclic === true`、投影曲线具非退化跨度（至少存在一个中间采样点距起点 $> 10^{-6}$）且起止投影点屏幕距离 $\le 10^{-6}$ 时返回 `{ closed: true }`（不要求起止切向同向，直角闭合周界亦为闭合；非周期折返路径 `A → B → A` 仍为开放曲线分支）。
- **纯可重复放置钩子 `placeTickLabel`**：`AxisTickLabelPlacementContext` 新增必填字段 `rotate: number`。`placeTickLabel` 冻结为无副作用、幂等、可重复调用的纯放置函数，在初始放置、自动旋转的每个候选角试算、`ellipsis` / `wrap` 重测后的重新放置以及 `stagger` 叠加层间距（通过累加后的 `tickLabelGap`）时均以当次试算的 `size` 与 `rotate` 调用；返回的 `textAlign` 作为默认对齐（显式 `tickLabels.textAlign` 优先），省略时按统一法向投影规则推导。
- **首段布局上下文透传有效 `roleRanges`、`fixedRangeRoles` 与两段建尺边界**：`CoordinateLayoutContext` 新增可选字段 `roleRanges?: Readonly<Partial<Record<DimensionRole, NumericRange>>>`（当前有效 Guide 跨度覆盖）与 `fixedRangeRoles?: ReadonlyArray<DimensionRole>`（由坐标解析层按终段同一显式连续 `scale.range` 谓词透传，消除首段端点等值猜测导致显式范围与画布初始跨度重合时被误缩的问题），用于对齐首段与终段的轴线投影跨度、显式范围与闭合拓扑。延续 [ADR-038](./038-thin-extension-contracts-and-naming.md) 的两段建尺分工：首段自动留白/半径收敛循环属于**基于预备比例尺的布局试算**（并在每轮试算范围上按 `ticks.density` 重算可见刻度；声明 `initialRanges[role] === null` 的延迟建尺角色首段跳过）；最终渲染的刻度集合、`avoid` 与 `bounds` 始终以**终段不可变比例尺与刷新后的 `visibleTicks`** 为唯一真源（本决策不向 `CoordinateLayoutContext` 暴露原始比例尺操作或重建自定义比例尺）。

理由：

1. **精确几何事实零启发式**：三态互斥联合直接以 `straight: true` 区分直线开放轴与带箭头端点的开放曲线轴，杜绝采样点间弯曲造成的误判，并使所有近水平直线开放轴（含 2D X 轴、水平 1D 轴、近水平极坐标径向轴）享有完全一致的行为。
2. **尊重两段建尺薄契约边界**：透传 `roleRanges` 闭合裁弧拓扑一致性，同时保持 `CoordinateLayoutContext` 精简不耦合终段比例尺重建逻辑。

### 2. 统一贴轴近轴端点定位、OBB 碰撞与单调留白收敛

- **近轴端点对准刻度（初始放置契约）**：未提供 `placeTickLabel` 时，设标签未旋转宽高 $(W, H)$、当前顺时针旋转角 $\theta$（屏幕 y 向下，`0°` 为 `+x`）、阅读方向 $\mathbf{e}_x = (\cos\theta, \sin\theta)$、行高方向 $\mathbf{e}_y = (-\sin\theta, \cos\theta)$、轴外法向 $\mathbf{n}$、刻度外端基准点 $\mathbf{a} = \text{point} + (\text{tickLength} + \text{gap})\mathbf{n}$，令 $s = \mathbf{e}_x \cdot \mathbf{n}$、半高法向支撑 $h_n = \frac{H}{2}|\mathbf{e}_y \cdot \mathbf{n}|$，近平行阈值冻结为 $\varepsilon = 10^{-6}$：
  - $|s| \le \varepsilon$：居中贴轴，$\mathbf{c} = \mathbf{a} + (\frac{W}{2}|s| + h_n)\mathbf{n}$，默认 `textAlign = 'middle'`；
  - $s < -\varepsilon$：文字尾端中点对准刻度法向延长线，$\mathbf{c} = \mathbf{a} - \frac{W}{2}\mathbf{e}_x + h_n\mathbf{n}$，默认 `textAlign = 'end'`；
  - $s > \varepsilon$：文字首端中点对准刻度法向延长线，$\mathbf{c} = \mathbf{a} + \frac{W}{2}\mathbf{e}_x + h_n\mathbf{n}$，默认 `textAlign = 'start'`。
  - **保证范围**：该公式保证**初始放置阶段**（尚未执行 `stagger` 法向错行与 `bounds: flush` 切向推回前）标签旋转矩形距轴线的最小法向距离恒等于 `tickLength + gap`，且近轴端正对刻度法向延长线；多行文本自动向贴轴一侧对齐，用户显式 `tickLabels.textAlign` 优先。
- **精确 2D OBB 分离轴碰撞判据**：冲突检测统一采用 2D 旋转矩形（OBB）分离轴（SAT）判定。对两个旋转矩形 $A, B$ 与非负投影间隔阈值 `separation`，沿两矩形共 4 条局部单位轴 $\mathbf{a}$ 计算投影间隙 $g(\mathbf{a}) = |(\mathbf{c}_B - \mathbf{c}_A)\cdot\mathbf{a}| - (r_A(\mathbf{a}) + r_B(\mathbf{a}))$；当且仅当在全部 4 条局部轴上均满足 $g(\mathbf{a}) < \text{separation}$ 时判为冲突（`separation` 定义为 SAT 分离轴上的最小投影净距而非欧氏角点距离：`separation === 0` 时仅边缘相切不判重叠，`0°` 水平文本下与既有正交包围盒间隙判据完全一致）。
- **硬基础约束、溢出参照边界与单调自动留白收敛**：
  - **固定绘图区覆盖（`plotAreaOverride`）**：永不因刻度标签收缩，标签直接在固定区域上执行 `avoid` 与 `bounds`。
  - **各坐标系硬基础约束（保持既有优先级不变）**：
    - `cartesian2D`：显式 `margin.<side>` 逐边覆盖自动结果并锁定该边（不因轴溢出扩展）；省略 `margin.<side>` 的边以 `reserve.<side>` 为硬下界。
    - `cartesian1D`：硬基础约束为 `margin` 与 `reserve` 逐边相加。
    - `polar1D` / `polar2D`：硬基础约束为逐边 `max(margin.<side> ?? reserve.<side>, reserve.<side>)`。
    - 硬基础约束本身已导致可用绘图区宽/高非正（或极坐标可用外半径 $\le 0$）时，立即抛出 `RetikzPlotError`。
  - **取消首轮未避让静态预留 + 既有画布参照边界单调收敛**：
    - 首轮试算直接从**硬基础约束扣除后的可用区域**起步，不再预先叠加未经避让的静态标签估算（避免小画布上可避让的宽标签在避让前被误杀）。
    - **溢出参照边界**：不改变既有图例定位契约——笛卡尔 2D / 1D 延续既有画布外框 `[0, width] × [0, height]` 作为实际 4 角点 OBB 的溢出参照边界：其中 `cartesian2D` 延续既有仅对刻度标签与刻度标记收敛留白（含原点轴刻度标签，不因长或切向偏移的轴标题压扁 2D 绘图区；被显式 `margin.<side>` 锁定的边允许保留剩余溢出且不扩展），`cartesian1D` 延续既有同时计入刻度标签、刻度标记与轴标题；极坐标 1D / 2D 检查外侧角轴避让后实际 4 角点 OBB 相对 `plotArea` 的外溢，反推所需外半径收缩量。
    - **单调累进与终止**：迭代内累计的额外自动留白（及极坐标外半径收缩量）**单调不减**，不在后续轮次因标签被隐藏或变窄而反向回收（保证无震荡并在有限轮内终止）。若某轮累计后耗尽可用绘图区或外半径（$\le 0$），抛出 `RetikzPlotError`；若达到轮数上限时仍为合法正区域，保留最后一轮合法布局（允许保留剩余溢出）。
    - 极坐标内侧角轴不消耗外半径，并在初始放置、旋转与 `stagger` 时统一经 `placeTickLabel` 将径向距离下界截断至圆心（半径 $\ge 0$）。

理由：

1. **视觉指代准确且无双算/穿轴**：单一方程统一覆盖全部正交轴、斜轴与径向轴，OBB 判重消除斜标签误藏。
2. **稳定收敛且不侵蚀图例定位契约**：取消首轮静态估算避免过早误杀小画布，单调累进保证有限轮稳定收敛无震荡。

### 3. 用户侧 Schema 收口为“五类扁平避让策略链 + 独立轴端边界 + 严格结合律 `'auto'` 重置”

- **职责正交拆分**：`AxisTickLabelLayoutSchema` 重塑为 `false | 'auto' | { avoid?, bounds? }`，移除旧平铺字段 `rotate`、`hide`、`sampleSize`。
- **五类扁平原子避让策略（单层 `kind` 判别联合，无等价重复写法）**：
  1. `rotate`：自动旋转（`angles` 非空，省略默认 `[0, -30, -45, -60, -90]`；`recoverWhenFailed` 省略默认 `true`；`sampleSize` 整数 $\ge 2$）。
  2. `stagger`：沿法向错行（`rows` 整数 $\ge 2$，省略默认 `2`；`gap` 非负，省略沿用有效 `tickLabelGap`）。
  3. `ellipsis`：槽宽省略（`maxLines` 整数 $\ge 1$，省略默认 `1`：`1` 时 `nowrap` + `ellipsis`，$\ge 2$ 时 `wrap` + `ellipsis`；`separation` 非负，省略默认 `4`）。
  4. `wrap`：槽宽纯折行（`textWrap: 'wrap'` 且清除 Plot 层 `textOverflow`，无 `maxLines`；`separation` 非负，省略默认 `4`）。
  5. `hide`：重叠隐藏（`strategy` 为 `'greedy' | 'parity'`，省略默认 `'greedy'`；`preserveEnds` 省略默认 `true`；`separation` 非负，省略默认 `0`）。
- **严格结合律的 `layout` 重置合并**：`layout`、`layout.avoid` 与 `layout.bounds` 均支持 `'auto'` 标量重置；当 `layout`（或外层 `tickLabels`）由 `false` / `'auto'` 切换为非空对象时，合并函数显式物化未列出的 `layout` / `bounds` 兄弟键为重置态，确保 `tickLabels.layout` 在 Plot 多来源重放与 Chart `defaultPlot` 预合并中满足结合律 $(A \oplus B) \oplus C = A \oplus (B \oplus C)$。

理由：

1. **零重复语义与低样板**：扁平拆分 `ellipsis` 与 `wrap` 消除同义写法；单选策略仅需单元素数组，级联兜底按数组顺序显式执行。
2. **跨来源与跨预合并数学一致**：物化未列重置键使 `tickLabels.layout` 构成严格结合律幺半群，彻底消除 Chart 预合并与 Plot 逐层重放之间的结果分歧，且无需修改 `@retikz/chart`。

## 基础数据结构与公开契约

以下变更均归属 `@retikz/plot` 并从包根统一导出（未列出的既有成员保持不变）。TypeScript 公开类型静态约束结构形态（`kind` 判别分支、三态拓扑互斥与非空元组），数值域约束（有限性、整数、`sampleSize >= 2`、`rows >= 2`、`maxLines >= 1`、非负间距与容差）由对应公开 Zod Schema 在入口强校验。

### 1. 坐标轴几何与布局上下文契约变更

- **删除根导出**：`AxisTickLabelLayoutDescriptor`
- **变更 `AxisGeometry`（三态拓扑互斥联合）**：

```ts
type AxisGeometryBase = Readonly<{
  baseline: ReadonlyArray<PathCommand> | null;
  sampleAt: (mappedValue: MappedRoleValue) => AxisPointFrame | null;
  sampleAtRatio: (ratio: number) => AxisPointFrame | null;
  /** 无副作用幂等放置回调；在初始定位、候选角试算、重测与错行时均可重复调用 */
  placeTickLabel?: (context: AxisTickLabelPlacementContext) => AxisTickLabelPlacement;
  allowCrossing?: boolean;
  titleFallbackRotation?: number;
}>;

export type AxisGeometry = AxisGeometryBase &
  (
    | Readonly<{ closed: true; straight?: never; endpoints?: never }>
    | Readonly<{ closed?: false; straight: true; endpoints: readonly [negative: Position, positive: Position] }>
    | Readonly<{ closed?: false; straight?: false; endpoints?: readonly [negative: Position, positive: Position] }>
  );
```

- **变更 `AxisTickLabelPlacementContext`**：

| 字段           | 变更 | 类型               | 必填 | 说明                                                                      |
| -------------- | ---- | ------------------ | ---- | ------------------------------------------------------------------------- |
| `rotate`       | 新增 | `number`           | 必填 | 本次放置/试算使用的顺时针旋转角（度），未旋转时为 `0`                     |
| `size`         | 澄清 | `TextBlockMetrics` | 必填 | 本次放置/试算使用的未旋转文本块逻辑尺寸（`ellipsis` / `wrap` 重测后更新） |
| `tickLabelGap` | 澄清 | `number`           | 必填 | 刻度末端到标签的法向间距（错行阶段包含当前层的额外法向偏移）              |

- **变更 `CoordinateLayoutContext`**：

| 字段              | 变更 | 类型                                                      | 必填 | 说明                                                                                              |
| ----------------- | ---- | --------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------- |
| `roleRanges`      | 新增 | `Readonly<Partial<Record<DimensionRole, NumericRange>>>` | 可选 | 当前有效 Guide 范围覆盖；省略表示无覆盖，使首段试算与最终轴投影一致                               |
| `fixedRangeRoles` | 新增 | `ReadonlyArray<DimensionRole>`                           | 可选 | 声明了显式连续 `scale.range` 的固定范围角色列表；省略表示无固定范围角色，首段试算不重映射这些角色 |

- **变更 `AxisTextLayout`**：
  - `textAlign` 缺省对齐语义明确为 Core `NodeTextAlign` 约定值 `'middle'`；
  - `style` 的 `textOverflow` 扩展为 `IRPlotGuideTextStyle['textOverflow'] | null`（`null` 仅用于 Plot 内部清除 Plot 基线 `tickLabels.textOverflow`，下沉至 Core `IRNode.layout` 时省略该字段，不向 Core 传 `null`）。

### 2. 刻度标签布局常量、Schema 与根导出变更

- **新增根导出常量与类型**：

```ts
export const AxisTickLabelAvoidKind = {
  Rotate: 'rotate',
  Stagger: 'stagger',
  Ellipsis: 'ellipsis',
  Wrap: 'wrap',
  Hide: 'hide',
} as const;

export type AxisTickLabelAvoidKind = ValueOf<typeof AxisTickLabelAvoidKind>;
```

- **保留既有根导出常量**：`AxisTickLabelHideStrategy`（`'greedy' | 'parity'`）、`AxisTickLabelOverflow`（`'allow' | 'hide' | 'flush'`）、`AxisTickLabelOrientation`（`'horizontal' | 'vertical' | 'axis'`）。
- **新增 / 变更 / 删除根导出 Schema 与 IR 类型**：

| 符号                                   | 类别   | 变更       | 说明                                                                                                 |
| -------------------------------------- | ------ | ---------- | ---------------------------------------------------------------------------------------------------- |
| `AxisTickLabelAutoRotateSchema`        | Schema | 删除       | 替换为 `AxisTickLabelRotateStrategySchema`                                                           |
| `AxisTickLabelAutoHideSchema`          | Schema | 删除       | 替换为 `AxisTickLabelHideStrategySchema`                                                             |
| `AxisTickLabelRotateStrategySchema`    | Schema | 新增       | `kind: 'rotate'`（`angles` 非空有限数、`sampleSize` 整数 $\ge 2$）                                   |
| `AxisTickLabelStaggerStrategySchema`   | Schema | 新增       | `kind: 'stagger'`（`rows` 整数 $\ge 2$、`gap` 非负）                                                 |
| `AxisTickLabelEllipsisStrategySchema`  | Schema | 新增       | `kind: 'ellipsis'`（`maxLines` 正整数、`separation` 非负）                                           |
| `AxisTickLabelWrapStrategySchema`      | Schema | 新增       | `kind: 'wrap'`（`separation` 非负，无 `maxLines`）                                                   |
| `AxisTickLabelHideStrategySchema`      | Schema | 新增       | `kind: 'hide'`（`strategy`、`preserveEnds`、`separation` 非负）                                      |
| `AxisTickLabelAvoidStrategySchema`     | Schema | 新增       | 上述 5 项按 `kind` 判别的联合 Schema                                                                 |
| `AxisTickLabelBoundsSchema`            | Schema | 保留       | `{ overflow?, tolerance? }`                                                                          |
| `AxisTickLabelLayoutSchema`            | Schema | 变更       | `false \| 'auto' \| { avoid?: false \| 'auto' \| NonEmptyTuple, bounds?: false \| 'auto' \| Bounds }` |
| `IRPlotAxisTickLabelRotateStrategy`    | Type   | 新增       | `rotate` 策略公开类型                                                                                |
| `IRPlotAxisTickLabelStaggerStrategy`   | Type   | 新增       | `stagger` 策略公开类型                                                                               |
| `IRPlotAxisTickLabelEllipsisStrategy`  | Type   | 新增       | `ellipsis` 策略公开类型                                                                              |
| `IRPlotAxisTickLabelWrapStrategy`      | Type   | 新增       | `wrap` 策略公开类型                                                                                  |
| `IRPlotAxisTickLabelHideStrategy`      | Type   | 新增       | `hide` 策略公开类型                                                                                  |
| `IRPlotAxisTickLabelAvoidStrategy`     | Type   | 新增       | 5 类避让策略联合类型                                                                                 |
| `IRPlotAxisTickLabelBounds`            | Type   | 新增       | 启用态轴端边界对象类型                                                                               |
| `IRPlotAxisTickLabelLayout`            | Type   | 变更       | 启用态布局对象类型 `{ avoid?, bounds? }`；`IRPlotAxisTickLabels['layout']` 为 `false \| 'auto' \| IRPlotAxisTickLabelLayout \| undefined` |
| `IRPlotAxisTickLabels`                 | Type   | 新增根导出 | 同步引用更新后的 `layout` 类型                                                                       |

```ts
export type IRPlotAxisTickLabelRotateStrategy = {
  kind: 'rotate';
  /** 非空候选旋转角列表（度，有限数）；省略为 [0, -30, -45, -60, -90] */
  angles?: [number, ...Array<number>];
  /** 全部候选角仍冲突时是否保留本步前结果；省略为 true */
  recoverWhenFailed?: boolean;
  /** 候选角判重采样数（Schema 校验整数 >= 2）；省略为全量 */
  sampleSize?: number;
};

export type IRPlotAxisTickLabelStaggerStrategy = {
  kind: 'stagger';
  /** 最大错行层数（Schema 校验整数 >= 2）；省略为 2 */
  rows?: number;
  /** 相邻错行层法向间距（用户单位，Schema 校验非负有限数）；省略沿用有效 tickLabelGap */
  gap?: number;
};

export type IRPlotAxisTickLabelEllipsisStrategy = {
  kind: 'ellipsis';
  /** 最大物理行数（Schema 校验正整数）；省略为 1（1 行 nowrap+ellipsis，>=2 行 wrap+ellipsis） */
  maxLines?: number;
  /** 相邻槽位在 SAT 分离轴上的最小间隔（用户单位，Schema 校验非负有限数）；省略为 4 */
  separation?: number;
};

export type IRPlotAxisTickLabelWrapStrategy = {
  kind: 'wrap';
  /** 相邻槽位在 SAT 分离轴上的最小间隔（用户单位，Schema 校验非负有限数）；省略为 4 */
  separation?: number;
};

export type IRPlotAxisTickLabelHideStrategy = {
  kind: 'hide';
  /** 重叠隐藏策略；省略为 'greedy' */
  strategy?: 'greedy' | 'parity';
  /** 开放轴尽量保留首尾、闭合轴仅锚定首项；省略为 true */
  preserveEnds?: boolean;
  /** SAT 分离轴上的最小投影净距（用户单位，Schema 校验非负有限数）；省略为 0 */
  separation?: number;
};

export type IRPlotAxisTickLabelAvoidStrategy =
  | IRPlotAxisTickLabelRotateStrategy
  | IRPlotAxisTickLabelStaggerStrategy
  | IRPlotAxisTickLabelEllipsisStrategy
  | IRPlotAxisTickLabelWrapStrategy
  | IRPlotAxisTickLabelHideStrategy;

export type IRPlotAxisTickLabelBounds = {
  /** 轴端越界处理策略；省略为 'flush' */
  overflow?: 'allow' | 'hide' | 'flush';
  /** 仅用于 overflow === 'hide' 的越界容差（用户单位，Schema 校验非负有限数）；省略为 1 */
  tolerance?: number;
};

export type IRPlotAxisTickLabelLayout = {
  /** 冲突避让策略链；false 禁用，'auto' 恢复几何默认，非空元组按序执行 */
  avoid?: false | 'auto' | [IRPlotAxisTickLabelAvoidStrategy, ...Array<IRPlotAxisTickLabelAvoidStrategy>];
  /** 轴端边界收敛策略；false 禁用，'auto' 恢复默认（开放直线轴 flush），对象配置覆盖 */
  bounds?: false | 'auto' | IRPlotAxisTickLabelBounds;
};
```

## 行为、失败语义与兼容性

### 1. 缺省策略链与完整默认行为

- **`layout === false`**：跳过全部 `avoid` 与 `bounds`，仅执行显式固定旋转（`rotate` / `orientation`）与统一贴轴定位。
- **`layout` 省略、`'auto'`，或 `layout.avoid` 省略 / `'auto'`（完整默认链）**：
  - 满足**非退化开放直线轴**（`straight === true` 且 $L > 10^{-9}$）且弦向偏水平（$|\mathbf{u}_x| > |\mathbf{u}_y|$）：完整默认链为 **`[{ kind: 'rotate' }, { kind: 'hide' }]`**（先以 `[0, -30, -45, -60, -90]` 试转，仍冲突时回落 `greedy` 隐藏，与既有 2D X 轴默认一致并自然涵盖水平 1D 轴与近水平极坐标径向轴）。
  - 其余全部轴（垂直/陡斜直线轴 $|\mathbf{u}_y| \ge |\mathbf{u}_x|$、开放曲线轴、退化端点轴、闭合轴、极坐标角轴）：完整默认链为 **`[{ kind: 'hide' }]`**（不自动旋转，保留既有默认 `greedy` 重叠隐藏）。
- **`layout` 省略、`'auto'`，或 `layout.bounds` 省略 / `'auto'`**：满足非退化开放直线轴时默认 `{ overflow: 'flush', tolerance: 1 }`；闭合轴、开放曲线轴与退化端点轴跳过 `bounds`。

### 2. 标签顺序、有序策略链转换与 Core 继承边界

- **输入与输出顺序**：标签最终输出严格保持 `visibleTicks` 输入顺序；同位置/重合刻度保留为独立项参与判重。`0` 标签返回空；`1` 标签时所有 `avoid` 步骤为空操作，非退化开放直线轴 `bounds` 照常执行。交叉点角落标签（`crossing.label === 'corner'`）独立放置，不参与 `avoid` 与 `bounds`。
- **每步策略的可观察语义（允许重复 `kind`，均确定性求值）**：
  1. **`rotate`**：若存在显式 `tickLabels.rotate` / `orientation` 或当前标签在 `separation = 0` 下无 OBB 冲突，跳过；否则对全量或按 `sampleSize`（$\ge 2$）均匀采样的子集，按当前实测尺寸与无错行基准依次调用放置函数试算各候选角：首个在采样集上零冲突的角度即提交到全量标签，并**彻底清除此前的错行状态**（后续 `ellipsis` / `wrap` 重测亦保持无错行基准，不再恢复旋转前错行层）；若全部候选角均冲突，`recoverWhenFailed !== false` 时保持本步进入前的完整结果不变，`recoverWhenFailed === false` 时提交最后一个候选角 `angles[angles.length - 1]` 并清除此前错行状态。
  2. **`stagger`**：若当前标签在 `separation = 0` 下无 OBB 冲突，跳过；否则**替代**（不叠加）已有错行状态，基于当前各项尺寸与旋转角计算最大法向跨度 $H_{\text{band}} = \max_i (W_i |\mathbf{e}_{x,i}\cdot\mathbf{n}_i| + H_i |\mathbf{e}_{y,i}\cdot\mathbf{n}_i|)$ 与层步长 $\Delta = H_{\text{band}} + (\text{gap} ?? \text{tickLabelGap})$，在有效层数范围 $k \in [2, \min(\text{rows}, n)]$（当 `rows > n` 时不重复评估等价分配）依次以层号 $r = i \bmod k$ 与叠加间距 `tickLabelGap + r * Δ` 重新定位：提交首个零 OBB 冲突的 $k$，若至上限仍有冲突则提交该上限层数供后续策略继续消解。
  3. **`ellipsis` / `wrap`**：若当前标签在 `separation`（省略默认 `4`，单位为用户单位）下无 OBB 冲突，跳过；否则基于**轴基线文本样式**（重复执行时按当前存活标签重算，不叠加污染）计算每项 $i$ 的相邻槽宽：
     - **轴参数空间邻接顺序（区分输出顺序）**：槽宽邻接按各刻度沿轴比例尺映射值 `mapped` 升序排列（等值按输入索引保序）确定——开放轴取排位 `k - 1`（若 `k > 0`）与 `k + 1`（若 `k < n - 1`）；闭合轴取 `(k - 1 + n) % n` 与 `(k + 1) % n`（`n >= 2`）；计算完成后输出仍保持原始 `visibleTicks` 顺序。对于多圈覆盖（如 `0° → 450°`）或自交折返曲线上非参数相邻的屏幕近邻碰撞，不在槽宽计算中跨圈匹配，交由后续 `hide` 策略经 2D OBB 判重兜底。
     - 对每个空间邻居 $j$，弦长 $D_{ij} = \|\mathbf{p}_j - \mathbf{p}_i\|$，若 $D_{ij} \le 10^{-9}$ 则槽宽为 `0`；否则弦单位向量 $\mathbf{u}_{ij} = (\mathbf{p}_j - \mathbf{p}_i)/D_{ij}$、对齐因子 $\alpha_{ij} = |\mathbf{e}_{x,i}\cdot\mathbf{u}_{ij}|$，若 $\alpha_{ij} \le \sin(15^\circ)$（近垂直）不施加宽度约束（$\infty$），否则约束为 $(D_{ij} - \text{separation}) / \alpha_{ij}$。
     - 取最小槽宽 $w_{\text{slot}}(i)$，与基线 `maxTextWidth`（存在时取 $\min$）求得 `effectiveMaxTextWidth`；若有限且 $> 0$，更新文本流覆写并经 `textMeasurer` 重测后按当前旋转角与当前有效错行层重新定位；否则保留原样式跳过。
     - **与 Core 宿主及祖先 Scope 继承边界**：
       - `ellipsis` 下沉 `maxTextWidth`、`textWrap`（`maxLines <= 1` 为 `'nowrap'`，否则 `'wrap'`）与 `textOverflow: { mode: 'ellipsis', maxLines: maxLines ?? 1 }`，完整覆盖 Plot 与 Core 默认 `textOverflow`；
       - `wrap` 下沉 `maxTextWidth`、`textWrap: 'wrap'` 并**清除 Plot 层（主题/规则/局部 `tickLabels`）的 `textOverflow`**（下沉至 Core `IRNode.layout` 与调用 `textMeasurer` 时均省略 `textOverflow`）。
       - Plot 不修改 Core `TextLayoutSchema` 或无槽位测量协议：Plot 测量、OBB 几何判定与最终下沉 Core 节点的排版一致性，以**最终下沉 Core 节点未受外部宿主主题（`theme.defaults.node`）或祖先 `Scope.defaults.node` 施加额外节点级固定 `width`、节点 `scale` 或默认 `textOverflow`**为前提；仅当生效配置中无 `textOverflow`（含无 `maxLines` 的 `{ mode: 'clip' | 'trim' | 'ellipsis' }`）时，`wrap` 不限制物理行数且保留不可断超宽字素/公式的实测超宽。若外部宿主设置了默认 `textOverflow`，无槽位测量器与节点下沉共同继承该溢出策略。
  4. **`hide`**：使用 `separation`（省略默认 `0`）执行 OBB 判重，无冲突直接返回：
     - **开放轴（`closed !== true`）**：`greedy` 在 `preserveEnds !== false` 时先锁定 `items[0]`，仅当 `items[n - 1]` 不与 `items[0]` 冲突时锁定末项，再按序贪心保留与已保留项（含已锁末项）无冲突的中间项；`preserveEnds === false` 时从首项纯贪心。`parity` 对满足 `stride < n` 的有限序列 `stride = 2, 4, 8, ...` 构造候选子集（`i % stride === 0`，若 `preserveEnds !== false` 并入 `0` 与 `n - 1`），返回首个零冲突结果；若全部有限步长仍冲突（含首尾自身冲突情形），回落至上述 `greedy`（保证 `hide` 自身产出永不残留冲突）。
     - **闭合轴（`closed === true`）**：`preserveEnds` 仅锁定 `items[0]`（不强锁与首项相接的末项）。`greedy` 从 `items[0]` 起按 2D OBB 贪心保留，自动拦截末项与首项环回冲突；`parity` 对 `stride < n` 的有限序列 `stride = 2, 4, 8, ...` 取 `{ i | i % stride === 0 }` 执行全对 2D OBB 判重，返回首个零冲突结果，全部失败则回落闭合 `greedy`。

### 3. `bounds` 执行顺序、退化边界与空轴身份语义

- `bounds` 始终在全部 `avoid` 完成后执行，且仅作用于**非退化开放直线轴**（`straight === true` 且 $L > 10^{-9}$）；闭合轴、开放曲线轴与退化端点轴跳过。
- 沿弦单位向量 $\mathbf{u}$ 投影每项标签 OBB 4 角点得 $[\text{minProj}, \text{maxProj}]$：
  - `overflow: 'allow'`：不处理；
  - `overflow: 'hide'`：保留满足 $\text{minProj} \ge -\text{tolerance}$ 且 $\text{maxProj} \le L + \text{tolerance}$ 的项（`tolerance` 仅对 `'hide'` 生效，默认 `1`）；
  - `overflow: 'flush'`（默认）：若 $\text{maxProj} - \text{minProj} \ge L$，居中对齐至 $L / 2$（此时标签宽于整条轴，两端保留对称的最小剩余越界）；否则仅当 $\text{minProj} < 0$ 或 $\text{maxProj} > L$ 时沿 $\mathbf{u}$ 内推至 `[0, L]`。
- **约束优先级**：`flush` 优先保证非超长标签落入 `[0, L]` 内，平移后**不重跑 `avoid`**（因此极端窄轴上 `flush` 可能引入新重叠）；选择 `overflow: 'hide'` 或 `'allow'` 不在 `avoid` 之后引入新重叠（最终严格无重叠由 `avoid` 阶段如末尾 `hide` 保证）。
- **空轴身份与 provenance 语义**：隐藏标签永远不会移除刻度线/形状、轴基线、标题或网格线；当轴仍含任一可绘部件（基线、刻度标记或标题）时，轴级 `id` 与 `meta` provenance 完整保留。若某轴显式关闭基线、刻度标记与标题（纯标签轴）且全部标签被 `bounds: { overflow: 'hide' }` 移除导致无可绘内容，则延续既有空轴收口语义不发射空 `IRScope`（关联网格仍独立发射）。

### 4. 跨来源主题重放顺序与严格结合律合并语义

沿用 Plot 既有的**按来源顺序重放**机制（对每个来源依次应用该来源 `defaults` 与匹配 `axisRules`，高优先级来源的 `defaults` 可覆盖低优先级来源的 `axisRules`；随后应用局部 `guide`）。针对 `tickLabels.layout` 及外层 `tickLabels` 由 `false` 切为启用对象时的 `layout` 槽位，任意相邻两层（包括 Chart `mergePlotDefaults(themePlotDefaults, plotExtension.defaultPlot)` 预合并）统一遵循下述**严格满足结合律 $(A \oplus B) \oplus C = A \oplus (B \oplus C)$** 的合并规则（`tickLabels` 除 `layout` 外的其它视觉样式字段延续 Plot / Chart 既有通用合并行为），所有剩余未指定的默认值在全部合并完成后统一求值：

- **`bounds` 层合并（`false | 'auto' | IRPlotAxisTickLabelBounds`）**：
  - `override` 为 `undefined` 或空对象 `{}` → 返回 `base`；
  - `override` 为 `false` 或 `'auto'` → 返回 `override`；
  - `base` 为 `false` 或 `'auto'` 且 `override` 为非空对象 → 物化未列兄弟键为默认取值：`{ overflow: override.overflow ?? 'flush', tolerance: override.tolerance ?? 1 }`；
  - 两侧均为非空对象 → 逐键覆盖 `{ ...base, ...override }`；`base === undefined` → 返回 `override`。
- **`layout` 层合并（`false | 'auto' | IRPlotAxisTickLabelLayout`）**：
  - `override` 为 `undefined` 或空对象 `{}` → 返回 `base`（`{}` 为纯无操作稀疏对象，轴规则 Schema 照常拒收纯空规则）；
  - `override` 为 `false` 或 `'auto'` → 返回 `override`；
  - `base` 为 `false` 或 `'auto'` 且 `override` 为非空对象 → 物化未列兄弟键为重置态：`{ avoid: override.avoid !== undefined ? override.avoid : 'auto', bounds: override.bounds !== undefined ? mergeBounds('auto', override.bounds) : 'auto' }`；
  - 两侧均为非空对象 → `avoid` 整字段替换（`false` / `'auto'` / 非空元组不拼接，省略继承上游），`bounds` 按上述 `bounds` 规则合并；`base === undefined` → 返回 `override`。
- **外层 `tickLabels: false` 重启用时的 `layout` 重置保真**：当上游 `tickLabels === false` 且覆盖层为启用对象 `overrideTickLabels` 时，同步对其 `layout` 应用 `mergeLayout('auto', overrideTickLabels.layout)`（若覆盖层未写 `layout` 则物化为 `layout: 'auto'`，若写了部分对象如 `{ bounds: false }` 则物化为 `{ avoid: 'auto', bounds: false }`），确保外层 `tickLabels: false` 跨 Chart `defaultPlot` 预合并后仍不会泄漏低层 `layout.avoid` / `layout.bounds`。

### 5. 失败语义、诊断边界与跨入口等价性

- **按入口与诊断层区分的实际可见内容**：
  - **直接调用 `@retikz/plot` Schema / `PlotSchema.parse`**：
    - 原始 Zod issue：严格对象对旧键（`layout.rotate` / `layout.hide` / `layout.sampleSize`）在 `layout` 对象路径上报 `unrecognized_keys` issue（列出未知键名）；嵌套策略非法字段（空 `avoid`、空 `angles`、`sampleSize < 2`、`rows < 2`、`maxLines < 1`、负间距/容差、非有限数、未知 `kind`）在对应嵌套路径上报约束错误。
    - Schema 元数据：通过 `z.toJSONSchema` 导出的 `.describe()` 清晰说明 `avoid`、`bounds` 与 5 类 `kind` 变体的合法结构，供模型或工具检索。
  - **Core Composite 入口**：沿用宿主既有包装器，保留宿主 `irPath` 与底层 Zod issue 路径及消息，不泄漏未包装异常。
  - **CLI 适用边界**：`@retikz/plot` 当前尚未纳入 `@retikz/cli` 默认包目录（`CLI_PACKAGES` 仅涵盖 `core` / `extension` / `layout` / `standard`），本决策不扩展 CLI 接入；未来接入 CLI 时自动消费上述 `z.toJSONSchema` 元数据与 Zod issue 路径契约（按 0.x 无兼容层原则，不另加旧字段专用迁移拦截器）。
  - **Chart 三个入口**：
    - Chart Composite 入口按精确 recipe Schema 先行校验 `plotExtension`，以 Core 宿主包装保留原始 `ZodError` 路径与消息；
    - 直接调用 `prepareChartData` 时沿用既有 Chart 错误包装（取首条原始 issue 路径并转为 Chart 错误）；
    - 通过前置校验后生成完整 Plot IR 经 `PlotSchema.parse` 时，沿用 Chart 既有的 Plot 路径映射（映射回 `plotExtension.guides` / `defaultPlot` / `plotRules`）。
  - **运行时空间耗尽**：显式硬约束或单调收敛后实际留白/极坐标半径耗尽可用空间时，抛出结构化 `RetikzPlotError`。
- **兼容性 / Breaking（`0.2.0-alpha`，无兼容层）**：
  - 删除 `AxisTickLabelLayoutDescriptor` 与 `AxisGeometry.tickLabelDescriptor`；
  - `AxisGeometry` 改为三态拓扑互斥联合，`AxisTickLabelPlacementContext` 新增必填 `rotate: number`，`CoordinateLayoutContext` 新增可选 `roleRanges` 与 `fixedRangeRoles`；
  - `AxisTickLabelLayoutSchema` 替换为 `false | 'auto' | { avoid?, bounds? }`，删除 `AxisTickLabelAutoRotateSchema` 与 `AxisTickLabelAutoHideSchema`；
  - 修复 2D 笛卡尔旋转双算偏移并改为近轴端点对齐；开放轴 `preserveEnds: true` 在仅有两个冲突标签时不再残留重叠。
- **Plot / Vanilla / React / Chart 入口等价性**：
  - `@retikz/plot` JSON IR、`@retikz/plot-vanilla`（`InputPlotAxis` 与主题默认）与 `@retikz/plot-react`（`<Axis tickLabels={...} />`，复用 Vanilla Input）表达完全一致的 `tickLabels.layout` 契约与校验语义。
  - `@retikz/chart`（含 `-vanilla` / `-react`）通过 Chart Source 的 `plotExtension.guides`、`plotExtension.defaultPlot`、`plotExtension.plotRules` 以及运行时命名 `plotThemeDefinitions`（与 Chart 主题解析出的 `themePlotDefaults`）消费同一 Plot `tickLabels.layout` 语义，完整保留配方 `guides.replaceable` 权限校验；借助上述严格结合律合并规则，Chart 既有的 `mergePlotDefaults(themePlotDefaults, plotExtension.defaultPlot)` 预合并无需修改 Chart 源码即可与 Plot 来源重放在 `tickLabels.layout` 上保持完全等价。
