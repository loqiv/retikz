# Diagram 结构化制图设计

> 状态：Diagram 分组长期架构已确认。原 `@retikz/graph` 与泛化 `@retikz/diagram` 已移除，现按空间句法与职能拆分为 `link`、`lane` 两个首批包族（未来按需扩展 `tree`、`model`），Editor 继续保持独立边界。

## 1. 目标与顶层边界

Retikz 的两个顶层领域分组职责正交、互不依赖：

- **`viz`（数据驱动绘图）**：以度量空间与视觉编码为核心（Object-to-Space）；输入为数据集/记录表，无数据即无 `viz`。
- **`diagram`（结构化绘图）**：以对象间空间结构为核心（Object-to-Object）；输入为显式数据结构与内容（连接网络、并行轨道、严格树、静态契约块），依据结构规律自动排布与绘图。

`kernel`（`Node`、`Path`、`Scope`、`NodeTarget`、`Label`）与 `library`（`Layout`、`Standard Surface/Frame/Legend/Block`）已经完整提供图形句法的四大原子（节点、容器、连接器、标签）与无领域排版能力。Diagram 不再引入额外的通用中间关系本体层，各职能包直接将领域结构编译为 Core / Standard / Layout 公开图元。

公共输入只接受 JSON-safe Source IR，不支持直接内嵌 DOT、Mermaid、PlantUML 等文本 DSL；未来文本语法只能由外围 parser 生成同一 JSON 真源。Editor（selection、viewport、history、transaction、拖拽 session）不属于 Diagram IR。

## 2. 按空间句法拆分的包族格局

遵循两条命名与边界约束：**分组名 `diagram` 不兼任包名**；**包名采用简短英文单词表达上位结构职能，且不与子入口名重复**。遵循“按需建包、不预建空包”原则：

| 包族（各含核心 + `-vanilla` + `-react`） | 空间句法与底层范式                                                                                                                    | 子入口规划                                                                               | 状态         |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------- | :----------- |
| **`@retikz/link`**                       | `Link + Grouping`：节点、嵌套容器与显式连接网络（遵循极简隐喻原则，不混入 UML 强约定符号）                                            | `./flow`（首批）；未来 `./architecture`、`./state`                                       | **当前落地** |
| **`@retikz/lane`**                       | `Progression Axis × Parallel Lanes`：单向主推进轴（拓扑序 / 步序 / 阶段 / 时间刻度）× 并行轨道 + 轨上节点/区间条 + 跨轨连接与片段围栏 | `./branch`（首批）；未来 `./sequence`、`./timeline`、`./roadmap`、`./gantt`、`./journey` | **当前落地** |
| **`@retikz/tree`**                       | `Strict Tree`：单父严格递归树（无边表，Tidy / 径向 / 双侧展开，无交叉保证）                                                           | `./mindmap`、`./org`、`./fishbone`、`./wbs`、`./outline`                                 | 未来按需     |
| **`@retikz/model`**                      | `Link + Grouping + Structured Block` + 行业强约定符号（UML / ER），深度复用 `Standard Block` 与字段级连接                             | `./class`、`./er`、`./struct`                                                            | 未来按需     |

### 共享能力演进策略

- **纯图拓扑、算法布局与避障路由引擎（`@retikz/topology`）**：当前不提前抽包，先内聚在 `@retikz/link` 的清晰内部模块中；待 `diagram` 内出现第二个需要通用图布局/路由的包（如 `@retikz/model`）时抽为无框架纯 TS 底包 `packages/diagram/topology`；未来若 `viz`（`plot`/`chart` 的 `relation` 家族）或 `Editor` 产生跨组消费需求，再下沉至 `packages/library/topology`。
- **整图外框装配（Presentation / Frame / Legend）**：各包族基于 `@retikz/standard` 的 `Surface` / `Legend` 与 `@retikz/layout` 组合装配，不为了共享外壳保留泛化总包。

## 3. 完整图示装配层次

每个具体图类型按三个正交层次组织：

1. **`Presentation`**：title、description、legend 等位于绘图核心之外但属于完整图示的说明区域。
2. **`Frame / Appearance`**：组合 presentation regions 与 drawing core 的物理排列、外框、内边距、区块间距与包族主题外观，复用 Layout / Standard。
3. **`Drawing Core`**：具体图种（如 `link/flow`、`lane/branch`）拥有独立的窄 Source IR、resolve、确定性布局/路由求解、Core/Standard 物化与 renderer-neutral artifact。

间距严格按 owner 分离：整图外框到内容的 `frame padding`、各外围区域与绘图核心之间的 `section gap`，以及具体绘图核心内部的节点/层级/轨道间距，不得混为无坐标层级的通用 `spacing`。

## 4. Data、Resolve 与 Layout

Diagram 的稳定管线只有 Data、Resolve 与 Layout 三个阶段，不复制 Plot 的 Transform / Encoding / Scale / Coordinate 分层：

```text
Direct IR / Vanilla / React
  -> strict Source IR schema parse once
  -> domain resolve (identity, containment, defaults/theme merge)
  -> measurement via Core / Layout probe
  -> deterministic layout & routing solver
  -> materialize to Core Node / Path / Scope + Standard Surface / Legend
  -> Scene -> SVG / Canvas renderer
```

- **`@retikz/link/flow`**：使用平级 `nodes` / `groups` / `layouts` 目录与唯一 `children` 引用组织包含树，根级 `edges` 声明连接关系。节点直接复用 Core `Node` 视觉与形状契约（默认简洁圆角矩形），分组直接组合 `Standard Surface + Scope + caption + labels`，边直接下沉 Core `Path`（默认简洁正向箭头），不引入通用 UML `role` / `kind` / `status` 或 `graphRules`。
- **`@retikz/lane/branch`**：以平级 `nodes`（直接复用 Core `Node`）与有序 `branches`（相邻引用隐式连线，直接下沉 Core `Path`）为唯一拓扑真源，通过可替换 `BranchLayoutDefinition`（内置 `lanes`）计算主线同轨推进、分支轨道与跨轨正交圆角过渡线。

### 4.1 面向 AI 的组合式细粒度布局与路由原则

区别于传统声明式制图库将整图排布封装为单一黑盒 `layout` 开关的做法，Diagram 面向 AI 生成与迭代协作，将黑盒布局拆分为**正交、细粒度、可组合的多层级属性与确定性求解能力**：引擎负责精确文字测量、空间分配、大规模关系拓扑构建、端点分离与路径避障等几何计算；LLM 负责宏观构图与结构选择，并在渲染后结合视觉 review 定向微调局部属性。

在技术实现上，**具体元素承载丰富的细粒度属性契约，整体层支持宏配置（如传统 `layout`），且宏配置本质上是细粒度属性的预设（类似 Theme）**，两者共享同一套解析与消费模型：

- **直接局部覆盖（默认）**：无需展开整图，保留简洁的宏配置作为基线，直接通过具体元素的显式细粒度属性覆盖宏配置（优先级为 `宏预设 < 局部容器默认 < 元素显式属性`），适合低 token 的常规视觉 review 精调。
- **可选展开编译（CLI / LLM 按需）**：在 CLI 或面向 LLM 的工具链中，可按需将整体宏配置确定性解析/编译为各元素单独持有的细粒度声明式配置（仍为合法 Source IR），便于 LLM 看清全部生效策略并在此基础上继续优化；展开结果只物化声明式策略与高层约束，不回写脆性的绝对像素坐标或避障拐点。

细粒度能力按四个正交维度组织：

1. **宏观排布与关系构建**：大规模关系结构默认由拓扑/分层或轨道等确定性算法自动排布，同时允许在全局或局部作用域按需组合 `linear`、`grid`、`rank`、方向与间距约束，兼顾开箱出图与宏观版面控制力。
2. **容器与空间边界**：分组包裹、内边距、容器尺寸与内部子布局策略独立声明，与外层图示的 `frame padding`、`section gap` 保持正交。
3. **端点落位**：支持按边声明进出侧边 `side`、显式 `anchor` 与同侧多边防重叠分离策略，避免多条连线在节点边界堆叠。
4. **路径路由与避障**：支持直线、正交避障、弯折、贝塞尔与平滑经过点等路由策略，由引擎基于实测包围盒自动完成障碍物避让与边标签预留，不要求作者或 LLM 手算绝对坐标或折线拐点。

该组合式设计遵循三条护栏，以支撑“初稿生成 → 视觉 review → 定向微调”的收敛闭环：

- **渐进披露与高质量默认**：所有细粒度属性均保持可选并提供零重叠、不穿模的确定性默认；首轮仅需声明结构与少量高层意图即可出图，后续按视觉 review 结果按需叠加精调属性。
- **正交性与局部稳定**：不同维度的干预尽量互不反噬（例如调整单边路由或进出侧边不触发全局节点重排，调整局部容器排布不破坏外层结构），保证局部微调可预测、可收敛。
- **意图与结果分离、冲突显式诊断**：Source IR 只声明布局与路由意图/约束，不回写派生坐标或路径；当细粒度约束不可满足或互相冲突（如推进环、固定锚点冲突、同侧无可用分离槽位）时，必须 fail-loud 并返回可定位、可修复的诊断信息，供下一轮修正。

## 5. Editor 与迁移边界

- Editor 是跨领域交互能力，消费 Diagram Source IR 或计算 artifact；selection、viewport、history、transaction 与临时拖拽状态均不写入 Diagram Source IR。
- `0.x` 阶段架构迁移直接切换到新包名与新 `namespace`（`link` / `lane`），不保留旧 `@retikz/graph` / `@retikz/diagram` 的 re-export、alias、fallback 或双真源。
