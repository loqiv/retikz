# Standard Tier 2 Reuse

## Overview

把 Tier 2 composite 视为下层能力的领域组合与投影：凡是能 lower 到已有 Standard/Core 元素或能力，都必须直接复用其 canonical 契约、逻辑和输出路径。复用不只针对 schema/type，也包括 contract、provider、registry、布局与几何算法、transform、clip、style/theme、identity/namespace、diagnostics、artifact/manifest、compile/replay 及 adapter parity。Tier 2 只负责领域语义、组合以及必要的领域默认和约束；下层缺少通用能力时，应先补下层 capability，或登记显式 capability gap

## 边界

- 先读 [分层规范](SKILL.md)，再按实际改动读取 [schema](schema.md)、[contract](contract.md)、[providers](providers.md)、[pipeline-compile](pipeline-compile.md) 和 [功能测试](../../test/feature/SKILL.md)。本文件只负责跨层的完整复用判定与闭环门槛，不替代对应层级 reference
- 固定 `Tier 2 → Standard/Core` 的依赖方向。领域字段留在 Plot、Table 等 owner；去掉领域词汇后仍成立、且有多个消费者的绘图语义才下沉到 Standard/Core
- 以每个 lower target owner 的公开契约、canonical lowering/pipeline、compile、Scene 及 manifest/artifact 行为为 source of truth；Scope 只是最常见的审计案例，不是本文件的范围边界
- 如果 Tier 2 的生成结果可以表示为已有下层元素（例如 Scope、Node、Path、Label 或其他 Standard/Core capability），就使用该元素的拥有者和完整逻辑。没有对应下层 owner 时，先判断是否应新增通用 capability，不得在 Tier 2 复制一套等价实现

## 1. 冻结 lower target 与 surface

在设计或实现前，为每个生成的 lower element 和公开字段写清 owner、canonical 来源、默认值、refinement、作用范围、所选 lowering channel、目标和诊断。至少建立以下映射：

| lower target            | 权威 owner / 入口                                                                    | Tier 2 输入        | 下层完整能力                           | 领域专属部分                 |
| ----------------------- | ------------------------------------------------------------------------------------ | ------------------ | -------------------------------------- | ---------------------------- |
| 生成的元素或 capability | schema/type、definition、provider、registry、pipeline 或 compile 的 canonical barrel | 输入字段和组合位置 | 下层所有可观察属性、默认值、算法和输出 | 领域数据、语义解析、领域约束 |

一旦 composite 公开或生成一个已有下层元素，默认继承该元素的全部下层功能和语义，包括后续新增的 lower-facing 属性。领域 API 可以增加领域字段，但不得静默收窄、重命名后丢失或重新解释下层 surface。确需收窄时，必须作为显式领域设计例外，写明原因、替代入口、失败/诊断行为、owner、测试和退出条件

Scope 是常见的 lower target，其审计维度包括：

| 维度                 | Scope 的典型能力                                                                |
| -------------------- | ------------------------------------------------------------------------------- |
| group / identity     | `id`、`localNamespace`、`zIndex`、`meta`、`animations`                          |
| geometry / position  | `position`、`transforms`、`clip`、`boundingShape`                               |
| Theme environment    | `theme` 及其向后代 composite 的逐字段继承                                       |
| inherited appearance | 级联 graphic style、领域 defaults 通道（以当前 Core schema 为准）、`resetStyle` |
| child-owned          | `children` 及节点、路径、坐标的几何和显式样式                                   |

这些维度只能帮助发现缺口，不能成为可任意删减的字段白名单。对于明确拥有 Scope-backed public surface、或根语义就是一个 Scope container 的 composite，默认应能承载完整的 Core Scope surface

先确认所选输出通道：`CompositeDefinition` 统一通过 `prepare`、`layout`、`compose` 三阶段协作。`compose` 中用 `context.createScope()` 复用完整 `IRScopeProps`，沿普通 Scope 主链消费作者定位、变换、样式与 defaults；`context.placeChild()` 只负责放置已在 `layout` 中选中的子项，并由其外层数值变换与裁剪承接定位，不重新施加作者定位、身份、样式或 defaults。

| 阶段 / 通道 | 职责与规则                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `prepare`   | 声明稳定的直接子项句柄与只依赖输入的静态结构，不做子项测量或布局求解                                                           |
| `layout`    | 按父级 `CompositeLayoutRequest` 试算单轴/双轴贡献或完整局部布局，返回 `CompositeLayoutResult`                                  |
| `compose`   | 基于已选布局组装输出子项与产物；用 `context.createScope()` 承载 authored Scope surface，用 `context.placeChild()` 放置已选子项 |

## 2. 原子契约与底层逻辑复用

- 从拥有者 barrel 复用命名 schema/type/contract、definition/provider/registry 和 pipeline/compile 入口；不得复制相同字段声明或另造 lower target 的私有消费路径
- 复用下层元素时，直接调用或组合其 canonical lowering 逻辑，连同 strict unknown-field、默认值、refinement、错误/诊断、JSON 可序列化行为、布局/几何、样式继承和输出 artifact 一并复用。只复用 schema/type、随后自己重写 lowering，不算复用
- 不得在 Tier 2、adapter 或 renderer 中复制下层已有的查表/fallback、边界计算、测量、布局、transform/clip 合成、style/theme 解析、identity 生成、manifest/diagnostics 或 Scene 输出算法。需要改变领域输入时，只做最小的领域转换后继续走下层 canonical path
- 一次性的窄投影可以使用 `pick`、`omit`、`extend` 或 `.shape`；两个以上 Tier 2 重复同一投影或逻辑时，先评估是否应在下层补命名的原子契约或 capability
- 原子边界按可观察语义、不变量和扩展边界划分，不按字段机械拆分，也不为消除一次投影把消费方专属默认值或领域限制下沉

## 3. 完整 lowering 与组合语义

- 对每个生成的 lower element 建立“输入 → canonical lower owner/入口 → channel → 输出/诊断”的映射。每个接受的 lower-facing 字段必须直接 lower、经过明确领域转换后 lower，或作为显式例外拒绝/诊断/deferred；不得静默忽略、伪装成领域字段或由 adapter 私自消费
- 高层配方 / 领域薄封装的最小合法输入（仅填 Schema 必填字段）须在默认脚手架下自洽可编译，不得因自身默认脚手架违反配方不变量而在二阶段必崩；显式 `source.<field>` 与 `defaults.<field>` 共存时显式源字段必被消费；同时保留直达底层原子的透明覆写 / 逃生通道，并将底层校验错误路径反映射回上层源路径
- 消费 Core 主题的领域包命名 Theme Definition 须统一具备按 `CanonicalTheme`（至少 `mode` 与 `colors`）动态解析的能力，默认视觉优先映射主题 token 或 `'currentColor'`（不硬编码明暗失配色值），局部字体覆盖语义在包内与跨包保持一致（优先逐字段合并）
- 复用目标元素的全部 lower-facing surface；下层增加属性、默认值、refinement 或可观察输出时，Tier 2 不得继续依赖旧的局部副本。公开字段的收窄必须能在映射表和测试中被发现
- composite 暴露 group/inherited Scope 能力，或其领域契约明确表示生成 child 共享一个可观察的 Scope 时，按所选 channel 产出稳定的根 Scope（`expand` 为普通 `IRScope`，layout-aware `compile` 为受限 opaque Scope child），所有生成 child 放入其 children/replay 结构。多个 child 本身不是 wrapper 的充分理由；wrapper 的存在由组合语义决定
- 一旦根形状确定，空输入、嵌套和不同数据形态不能改变根输出契约。无 Scope 语义的普通多 child expand 可以保持数组；有 Scope 语义却省略 wrapper 时，必须给出跨 transform、style、clip、identity、bounds 的等价证明
- 外层 lower 属性只 lower 一次并作用于其声明的组合范围；不要把外层 position、transform、clip、style 或其他行为重复写入每个 child，也不要在 child 上重新实现下层算法
- 作者主位置使用下层 `position`，`transforms` 仅表达局部变换；点位置遵循 `T(position)·M`，anchor 位置遵循最终包络对齐，不把两种形式互换或转换为隐式 translate。布局求解与 replay 保留各自的数值变换职责
- 组合语义必须引用下层现有规则：普通 Scope transform 按其数组顺序应用，position 区分父坐标系原点与最终锚点对齐，普通 Scope clip 使用 Scope-local 坐标；layout-aware replay wrapper 的 clip 使用 placement 后的 parent-allocation 坐标，runtime transforms 也不等同于完整 `IRTransform`。级联 graphic style 向 child 继承，child 显式值优先，`resetStyle` 按命名通道切断继承。Theme 是独立环境，不因 `resetStyle` 被当作 graphic style 清除。若所选 channel 不支持其中一项，就改变 lowering 路径或显式拒绝，不自行发明等价语义

## 4. Identity 与跨元素组合

- `id` 是 contract，不是普通样式：对每个 lower target 都要追踪 authored id → 生成的 lower element → 下层定义的 parent namespace、anchor/reference、bbox、prune 和 artifact 行为。另行区分 compile occurrence path、领域 item key、宿主 embed id 与 provenance/locator；它们有不同生命周期、唯一范围、碰撞和重排稳定性，只有 owner 明确声明时才能建立映射。不得把数组下标、JSON 内容 hash 或未声明映射的宿主 embed id 冒充稳定 identity
- 写明 lower element 顺序、空输入、嵌套、外层与内部 transform 顺序、clip 范围、position/bounds、兄弟级 `zIndex`、重复 id、`localNamespace`、空 wrapper/prune 和生成 id 规则，并复用下层既有语义
- 写明默认值与显式值的优先级：用户显式 lower 值不能被 composite 默认覆盖，child 显式样式不能被继承默认覆盖；`undefined`、`false`、`0` 必须保持语义
- Scope `meta` 不自动继承给 child；必须说明用户 meta、root/child provenance 的落点、是否传播和字段级冲突规则，保留用户数据且不得无声覆盖
- 定位、检视与溯源消费编译 / 下沉阶段正向产出的轻量只读事实（如 `LayoutArtifact`、`PlotLoweredFacts`、`TableLayoutManifest`），不反向遍历 Core 场景树或重算几何投影

## 5. 闭环证据与例外

完成一个 composite 前，核对：领域 schema → 下层 schema/type/contract → factory/adapter → provider/registry → pipeline/lowering → canonical Core/Standard compile → IR/Scene、manifest/artifact 和 diagnostics → React/Vanilla parity → 中英文 docs → 最低测试证据。持久化或 registry-backed composite 必须补齐 `definition/registry`、options 注入、未注册诊断和公开导出；authoring-only Sugar 或 adapter-private 转换必须显式标明分类和 canonical Core IR source，不能用“definition 如有”绕过注册链

最低测试证据至少覆盖：每个 lower target 的 canonical path 和所选 expand/compile channel、nested namespace 与 duplicate id、empty/pruned wrapper、Theme 与 `resetStyle` 独立性、placement/transform 顺序、两种 clip 坐标、meta/provenance 落点、下层默认值/refinement/诊断、下层新增属性不被静默丢弃，以及 React/Vanilla canonical IR 或语义等价 Core contribution 对比。宿主 occurrence、embed 或 inspection sidecar 的差异必须有显式映射说明。公共 schema、IR、lowering 或用户可见行为变化，按 [功能测试](../../test/feature/SKILL.md) 留下行为、不变量、反例和最低测试层

任何不支持或延后的能力必须同时写明：字段和 lower element 清单、语义原因、替代入口、失败/诊断行为、owner 及对 lowering/docs/tests 的影响。永久例外还要固定公开契约和测试，不要求虚构退出日期；临时 `deferred` / `blocked` 则必须补风险、退出条件和承接位置，并在解除前只能称为未闭环，不能称为 complete 或 publish-ready

## Composite 标识与文件归属

- 同一 composite 的具体 Definition、创建工厂与依赖 Provider 合并为 owner-local `composite.ts`；schema、resolve、编译算法及独立 registry / 数据准备保持各自边界，`index.ts` 仍只做导出。合并时保持公开符号、初始化顺序与依赖方向，不跨包合并 adapter 工厂；删除原文件与遗留空目录，不保留转发层。
- Tier 2 核心包在零运行期依赖的公共 `constants.ts`（如 `_<domain>/constants.ts` 或 `schemas/constants.ts`）中定义 `<DOMAIN>_NAMESPACE`（`as const`）与 `<Domain>Type`（`as const` 对象 + 同名 `ValueOf` 类型）并从包根 `src/index.ts` 导出；包内 `defineComposite`、`*ProviderKey`、根 Schema `literal(...)` 及 `-vanilla` 适配器统一引用，不维护单文件 `*_TYPE` 常量或重复字符串字面量。
- `<Domain>Type` 的 IR 字符串值省略与所属 `namespace` 重复的后缀（如 `layout` 下用 `'flex' | 'grid' | 'overlay' | 'track'`）；跨命名空间收集或分发 composite 时必须按 `(namespace, type)` 隔离，不得仅按裸 `type` 去重或归类。
- 具名实现的 `CompositeDefinition` 三阶段回调统一按 `prepare<Domain>`、`layout<Domain>`、`compose<Domain>` 命名（简单透传或单行声明可直接内联），不再使用 `build<Domain>Structure`、`build<Domain>Output` 或在 `layout` 阶段使用 `compile<Domain>`；供其他 Tier 2 在 `layout` 阶段直接复用的纯数值布局求解器使用 `calculate<Domain>Layout` 与之区分。
