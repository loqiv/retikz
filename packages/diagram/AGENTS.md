# diagram 分组工作指南

本文件覆盖 `packages/diagram/` 的 Diagram 分组。全仓通用规则见根 [`AGENTS.md`](../../AGENTS.md)。涉及 Diagram 能力归属时先读 [`Diagram 结构化制图设计`](./_notes/architecture/diagram-design.md)。

## 分组职责

Diagram 是**结构化绘图**领域分组：依据显式的数据结构与内容（连接网络、并行轨道、严格树、静态契约模型），按空间句法与布局范式自动排布并下沉为 Core / Standard / Layout 公开图元，与数据驱动的 `viz` 分组平行且互不依赖。

- 分组名不兼任包名；包名不与子入口名重复。
- 各职能包直接消费 `@retikz/core`、`@retikz/math`、`@retikz/standard`、`@retikz/layout` 的公开能力，不得向底层反向注入领域语义，也不得建立平行 IR、Scene、renderer 或通用中间本体层。
- 面向 AI 采用“宏配置作为细粒度属性预设 + 默认局部覆盖 / 可选展开”模型，具体图种通过显式 `./<type>` subpath 导出，三包保持对称。

## 包家族

| 包                     | 解决的问题                                 | 拥有                                                                                          | 不拥有                                                |
| ---------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `@retikz/link`         | 节点、嵌套容器与显式连接网络的结构化自动图 | Link 外框装配、Flow Source IR、节点/分组/布局/边解析、自动布局、端点分离、避障路由与 artifact | 通用 UML 本体、Core / Layout / Standard 原语、Editor  |
| `@retikz/link-vanilla` | 无框架 authoring 与 SSR / mount 接线       | Input → Link Source 归一化与 runtime 接线                                                     | 领域 resolve、布局算法与渲染                          |
| `@retikz/link-react`   | JSX authoring                              | React 宿主与 Link Vanilla Input 接线                                                          | 领域 normalization、Scene、renderer                   |
| `@retikz/lane`         | 单向主推进轴 × 并行轨道的结构化自动图      | Lane 外框装配、Branch Source IR、轨道分配、跨轨连线与 artifact                                | 通用图分层布局、Core / Layout / Standard 原语、Editor |
| `@retikz/lane-vanilla` | 无框架 authoring 与 SSR / mount 接线       | Input → Lane Source 归一化与 runtime 接线                                                     | 领域 resolve、轨道布局与渲染                          |
| `@retikz/lane-react`   | JSX authoring                              | React 宿主与 Lane Vanilla Input 接线                                                          | 领域 normalization、Scene、renderer                   |

`link` 与 `lane` 分别按各自 release group 保持三包 lockstep；未来按需扩展 `tree`、`model` 及纯计算底包 `topology`（当前不预建空包）。具体输入、输出及缺口流向见就近包指南。

## 目录组织

- 核心包顶层按**图种公开子入口**（`flow/`、`branch/` 等）与**包内共享底座**（`_link/`、`_lane/`）切分。
- 共享底座（`_<family>/`）按**功能模块**聚拢（如 `theme/`、`foundation/`、`group/`），不按编译阶段拆成多层碎片目录。
- 子入口内部保留统一阶段命名（`schema` / `contract` / `resolve` / `providers` / `pipeline`），默认单文件起步，仅在该阶段超 500 行或包含多个独立子模块 / 内置 provider 时原地升级为同名目录；禁止在阶段目录下再重复子入口名（如 `flow/pipeline/flow/`）。

## 验证

工具链和默认验证范围沿用[根验证策略](../../AGENTS.md#验证策略)。公共契约变化时验证 direct IR / Vanilla / React 等价、SVG / Canvas 渲染及双语文档。
