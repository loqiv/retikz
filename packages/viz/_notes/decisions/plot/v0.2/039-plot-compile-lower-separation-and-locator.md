---
description: 将 @retikz/plot 顶层管线拆分为纯 Plot 编译与 Core 场景树下沉两段单向架构，确立四类产物契约、Composite 候选告警封存与正向定位事实协议
keywords: CompiledPlotPlan、LoweredPlotCandidate、PlotLoweredFacts、PlotLocator、Composite、compile、lower、Plot、管线分层
---

# ADR-039：Plot 编译与 Core 下沉分离及正向定位协议

- 状态：Accepted
- 决策日期：2026-12-25
- 关联：[版本规划](../../../roadmaps/plot/v0.2.md)、[可视化能力边界](../../../architecture/plot-visualization-complete.md)、[坐标语法设计](../../../architecture/plot-design.md)、[图元溯源与定位](../../../decisions/plot/settled/mark-provenance.md)、[ADR-033](./033-channel-data-diagnostics-and-fallback.md)、[ADR-035](./035-plot-lowering-contract-decoupling.md)、[ADR-036](./036-unified-coordinate-curve-projection.md)、[ADR-037](./037-plot-geometry-layer-and-core-boundary.md)、[ADR-038](./038-thin-extension-contracts-and-naming.md)
- 修订：
  - 收紧 [ADR-033](./033-channel-data-diagnostics-and-fallback.md) 的候选诊断快照不可变封存与 Composite 延迟发布边界；
  - 细化 [ADR-035](./035-plot-lowering-contract-decoupling.md) 的顶层下沉管线分层，将领域编译与 Core 场景树发射彻底分离；
  - 补齐 [ADR-037](./037-plot-geometry-layer-and-core-boundary.md) 中顶层管线纯 Plot 编译侧的零直接 Core 运行时与零场景树 IR 边界；
  - 将 [ADR-038](./038-thin-extension-contracts-and-naming.md) 的 `resolve[A-Z]` 命名守卫扩展至全包非 `resolve` 区域；
  - 完整继承 [图元溯源与定位](../../../decisions/plot/settled/mark-provenance.md) 的定位器身份、上下文消歧与可观察语义，仅以正向事实收集替代 Core 场景树反向遍历与查询期重投影

## 背景与目标

在 [ADR-037](./037-plot-geometry-layer-and-core-boundary.md) 与 [ADR-038](./038-thin-extension-contracts-and-naming.md) 完成领域几何抽离、扩展契约瘦身与下层 Core 运行时清零后，`@retikz/plot` 顶层管线仍存在四类架构耦合：

1. **Plot 领域编译与 Core 场景树发射交织**：多视图与分面布局、四类图元的领域投影与图例语义采样，和 Core 场景树节点/路径/步骤与 Standard 图例发射写在同一批模块与可变运行时状态中，纯领域编译结果无法脱离 Core 场景树独立表达与验证。
2. **定位器反向遍历 Core 场景树并重复投影区间**：定位器需要反向递归已生成的 Core 场景树提取数据项位置与路径渲染系列，并在查询期对自定义单元投影坐标系重新执行区间几何投影，既增加冗余计算，也把定位语义隐式耦合在 Core 场景树结构上。
3. **候选下沉产物与不可变诊断封存边界未显式建模**：Core 组合节点在布局协商期间按候选尺寸分别构建下沉子树，需要以显式的候选产物与不可变诊断快照将收敛试算、同尺寸复用、被拒绝候选静音与最终发布边界收口清楚。
4. **全包命名边界与编译侧静态门禁尚未闭环**：顶层管线仍残留大量非 `resolve` 层的 `resolve[A-Z]` 声明，且缺乏阻断纯编译侧反向依赖下沉侧或引入 Core 运行时/场景树的静态约束。

本决策的目标是将顶层管线划分为单向协作的**纯 Plot 编译子层（`compile`）**与**唯一 Core 场景树及宿主集成子层（`lower`）**，确立四类职责清晰、消费关系明确的管线产物、等价可观察的四类图元与定位器行为契约，并将零直接 Core 运行时导入与命名约束推广至全包。

## 核心决策

### 1. 管线两段单向边界：`compile` → `lower`

- **严格单向依赖**：顶层管线拆分为纯 Plot 编译子层与 Core 下沉子层。编译子层仅依赖下层领域契约、几何、提供者与解析层，**禁止依赖下沉子层**；下沉子层消费编译产出的领域计划，是包内唯一允许构造 Core 场景树 IR（`IRScene`、`IRScope`、`IRNode`、`IRPath`、`IRPathBase`、`IRStep`、`IRCoordinate`、`IRNodeDefault`、`IRNodeLabel`、`IRPathLabel`）、集成 Core 组合节点/路径步骤映射以及调用 Standard 图例呈现下沉的层。
- **编译侧零直接 Core 运行时与零场景树 IR**：纯编译子层只允许以纯类型方式引用 Core 值原子与无槽位文本测量协议，**禁止任何直接 `@retikz/core` 运行时值导入与任何 Core 场景树 IR 类型或值导入**；下层已受控的 Core 值协议继续留在既有边界内，不在 Plot 中复制 Core 权威语义。
- **曲线意图保真**：编译侧对路径几何采用纯领域曲线表达——常规线段、阶梯、样条与闭合区域以 `PathCommand` 序列表示，需要保留 Core `smooth` 语义的曲线（如 `catmullRom`）以有序投影顶点及张力参数表示，由下沉子层忠实发射原 `smooth` 步骤，避免改写 Core IR 结构或改变路径系列端点均值。

### 2. 四类职责清晰的管线产物与求值生命周期

1. **`PreparedPlotData`**（既有公开契约，保持不变）：承载根级与局部数据变换结果、数据视图及数据血缘；血缘直读入口继续直接消费它而不触发任何几何编译。
2. **`CompiledPlotPlan`**（纯 Plot 内存态编译产物，不定义 Zod Schema）：
   - 承载单次候选尺寸下的完整纯领域结果：画布尺寸、根与多视图/分面拓扑、最终不可变坐标帧与投影绑定、已收敛的轴几何布局与网格调度列表、跨面板标题几何、纯 Plot 语义图例规格（保留布局前按声明图例分配预留带的既有占位语义，不掺杂 Core 节点或 Standard 图例结构）以及四类图元的纯领域编译结果；
   - **按需探测与惰性消费边界**：允许编译期按需执行影响布局或几何的通道探测（如点半径、描边宽度、屏幕调整所需的通道、区间伴生投影通道以及开放路径动态填充探测），收敛试算轮与几何探测维持静音；纯视觉与标签通道的正式宿主投递仅在下沉阶段执行一次，未消费通道保持零求值零告警。
3. **`LoweredPlotCandidate`**（单次候选下沉结果）：
   - 持有最终 Core 场景子树、对应的 `CompiledPlotPlan`、不可变封存的告警快照（封存时切断内部可变行号数组引用，此后禁止继续写入）以及可选的 `PlotLoweredFacts`；
   - **Composite 候选隔离与发布契约**：组合节点按候选尺寸在其自身实例内缓存下沉结果并关联对应诊断快照，布局贡献探询（`contribution`）不触发候选编译；同尺寸缓存命中不重复编译与下沉，但仍按当前布局提案执行子布局测量；组合节点仅在 `compose` 阶段通过 Core 诊断接口登记最终选中候选的告警与发布回调，不直接提前调用外部回调，从而保证被父级拒绝的候选零告警泄漏、被采纳候选仅发布一次告警。独立下沉入口在单次下沉完成后立即发布一次告警。
4. **`PlotLoweredFacts`**（可选正向定位事实产物）：
   - 仅在定位器与血缘定位器入口按需启用正向收集，常规渲染不承担收集开销；
   - 在下沉完成节点/路径写入、身份装饰与步骤转换后正向记录最终宿主位置、身份、上下文、已绘制路径系列集合与路径端点坐标，彻底废除 Core 场景树反向递归遍历与定位期区间二次投影。

### 3. 四类图元可观察顺序、失败边界与收敛预算

- **Point**：
  - 坐标定向能力校验在行循环前执行；placement 或角色投影与 `(dx, dy)` 偏移在节点 writer 之前仅应用一次，writer 改写节点位置后不得重复叠加偏移；
  - 文本点图元在主文本与附属标签均缺失时直接跳过，不触发坐标切向计算与节点 writer，文本点附属标签保持在节点 writer 之前构造的既有顺序；
  - 坐标切向/法向计算保持惰性，仅在确认节点发射并执行完节点 writer 后基于编译期保留的映射角色参数（而非 writer 改写后的屏幕坐标）计算，并叠加至 `node.rotate`（缺失时取未编码静态 `rotate` 或 `0`）。
- **Interval**：
  - 单元投影参数校验与单元几何投影在编译期仅执行一次，并按坐标系是否声明显式 `projectCell` 记录几何来源（`'projectCell' | 'defaultContour'`）；下沉阶段构造节点时须隔离可变坐标数组，防止 writer 原地修改污染编译期几何真源；
  - 写回顺序保持：节点构造 → 通道投递 → 按 `CellGeometry.cornerRadius` 同步或清除圆角 → 溯源装饰、锚点与标签。
- **Path**：
  - 静态闭合、静态填充或坐标系默认闭合下禁止对象型 `connectNulls`（布尔 `connectNulls: true` 保持合法）；动态 `fill` 先在静音探测下决定分段形态，再在正式下沉时按分段代表行执行动态填充校验与告警；
  - 仅当至少产出一处有效路径时才建立该图元的结构定位作用域并为可投影行注册坐标锚点（坐标锚点注册准入与显式 `series` 的已绘制系列过滤保持独立）。
- **Link**：
  - 声明级目标引用校验（未知目标、后向声明引用、缺 `anchorId`、重复 id、整条 Link 目标、显式 steps 内引用）与静态 projection / connection 合法性校验在空数据时同样 fail-loud；
  - 混合端点须保留双端解析机会，不得因一端坐标缺失跳过而吞掉另一端的未知目标错误；
  - 坐标投影产生的丝带中心线校验单条连续开放路径，显式 `steps` 保持路径步骤映射语义与错误上下文；丝带宽度无有效值且无固定回退时跳过该实例，不发射路径且不注册锚点。
- **作用域排序与隔离**：
  - 同一作用域内全部图元（根/叠加共享根锚点、图元目标按坐标作用域隔离、分面面板内部独立隔离）均按**声明顺序**完成锚点/目标注册与 Link 符号引用解析；
  - 根级图层输出按所属坐标作用域排序键（叠加视图为 `placement.zIndex ?? 作用域声明序`，其余为作用域声明序）与 `markIndex` 排序，单个图层的 `mark.zIndex` 仅写入宿主图层属性；分面面板内图层按声明顺序输出。
- **收敛回路预算不变**：
  - 坐标轴外层溢出收敛仅在可精修条件下按各自上限执行（`cartesian2D` 默认 3 轮、`cartesian1D` 6 轮、自定义遵循 `maxAxisReservePasses`），耗尽静默定型；
  - 非分面 `markPadding × placement containment` 联合收敛上限 12 轮，不收敛 fail-loud；
  - 分面外层共享 `markPadding`（上限 12 轮）与面板内层 `placement containment`（上限 12 轮）保持各自独立预算，任一不收敛 fail-loud。

### 4. 定位器事实优先级与完整身份语义

正向收集后的定位器查询与既有可观察契约完全等价：

| 查询场景                                 | 唯一真源与命中前提                                                                                                                                                                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Point datum**                          | 最终 post-writer `node.position` 为数组时，取 `position + 作用域偏移`；非数组位置不命中                                                                                                                                                             |
| **Interval datum（显式 `projectCell`）** | 仅当最终 `node.position` 为数组（有效渲染数据项）时命中，并优先返回编译期 `(geometry.anchor ?? geometry.position) + 作用域偏移`（不受 writer 改写位置污染）                                                                                         |
| **Interval datum（默认轮廓采样）**       | 最终 post-writer `node.position` 为数组时，取 `position + 作用域偏移`                                                                                                                                                                               |
| **Interval series**                      | 仅响应显式 `encodings.series`（不因 `color` / `group` 自动生成）；优先按上述 Interval datum 事实求均值；无渲染命中时按编译期已缓存几何事实回退（零二次投影）                                                                                        |
| **Path datum**                           | 仅对已实际发射图层的 Path 作用域按帧与数据视图投影；仅当声明了显式 `encodings.series` 时按正向记录的 `renderedSeries` 过滤未绘出系列（仅按 `color` 分组不启用该过滤）                                                                               |
| **Path series**                          | 正向收集最终发射路径中全部有限数组型 `step.to` 坐标（加作用域偏移）的算术均值                                                                                                                                                                       |
| **Link datum**                           | 仅检查最终发射路径中**首条** `kind === 'move'` 步骤；其 `to` 为数组时返回 `to + 作用域偏移`（首条为符号目标或无 `move` 时返回 `null`，不跳过首条寻找后续数组 `move`）                                                                               |
| **多命中与跨上下文**                     | `datum` 匹配数不为 1 返回 `null`；`series` 在同一布局上下文（`coordinateView` / `arrangement` / `track` / `facet`）下合并全部命中坐标并取末项 `meta`，跨多个上下文返回 `null`                                                                       |
| **身份与血缘语义**                       | 保留 `markIndex`（无上下文默认 0、有上下文允许跨图元匹配）、面板局部 `transformedIndex`、`sourceIndex` / `sourceIndices`、`datumIdField` 唯一校验与 `anchorId` 最终覆盖顺序；`single` 实例不虚构 `transformedIndex: 0`；支持数值/字符串系列地址匹配 |

### 5. 全包命名边界与架构依赖约束

- **全包 `resolve[A-Z]` 命名约束**：除 `resolve` 领域确定化层本体与 `providers` 中真实的注册表合并导出（`resolve*Registry`）外，`@retikz/plot` 其余所有模块（含顶层管线与包根模块）禁止声明 `resolve[A-Z]` 命名的函数、变量或解构绑定；已稳定的公开对象属性、选项键与重导出（`PlotLocator.resolve`、`PlotLineageLocator.resolve`、`resolveLabel`、`resolveField`、`PlotThemeDefinition.resolve` 等）保持不变。
- **全包 Core 场景树与依赖约束**：
  - 除下沉子层外，全包禁止构造或引入 Core 场景树 IR（仅保留 `ChannelWriters` 宿主写入契约的四个宿主类型与血缘下沉公开返回类型所需的纯类型引用例外）；
  - 纯编译子层严禁直接运行时导入 `@retikz/core` 与反向依赖下沉子层；
  - 全包保持零运行时循环依赖与受保护分层零类型循环依赖。

## 公开 API 与跨包契约

- `@retikz/plot` 包根公开导出（含组合节点工厂、Provider、独立编译选项、异步数据准备、定位器与血缘入口）签名、选项键、返回值结构与持久化 `IRPlot` Schema **100% 保持稳定**；
- `@retikz/plot-react`、`@retikz/plot-vanilla`、`@retikz/chart` 无需修改源码或契约；
- 内部废除旧混杂下沉运行时、场景树反向遍历与查询期区间重投影旁路，不保留向后兼容双轨。

## 可观察行为、失败语义与兼容性

- **行为完全等价**：所有内置与自定义坐标系、四类图元、多视图/分面/分轨、位置调整、轴/网格/图例、诊断告警、溯源元数据与定位血缘查询与重构前完全一致；
- **定位器可用性与不抛约定**：数据集缺失（且未提供 `preparedData`）或画布尺寸非法时，普通与血缘定位器继续返回恒返回 `null` 的空定位器；开启定位器仍自动启用 `provenance` 与 `datumProvenance`，且单次血缘定位不重复执行数据变换或重复下沉；
- **零双轨清理**：所有被替代的旧管线实现与回退路径直接删除，不保留兼容封装。
