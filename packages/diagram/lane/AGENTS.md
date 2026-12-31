# @retikz/lane 工作指南

本文件覆盖 `packages/diagram/lane/`。全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，Diagram 分组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责

`@retikz/lane` 解决沿单向主推进轴（拓扑序、步序、阶段或时间刻度）× 并行轨道（Lanes）排布结构化图示的问题。当前首批提供 `./branch` 分支图子入口，直接基于 Core `Node` / `Path`、Layout 与 Standard `Surface` / `Legend` 下沉，不拥有通用图分层布局、Editor 或 renderer。

## 领域术语与包级命名

| 术语                                       | 含义与包内命名约束                                                                                                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Branch`（`BranchDiagram` / `BranchNode`） | Lane 首批图种（`./branch`），以共享 `BranchNode`（无正文与手写坐标，声明序兼作拓扑决胜序且禁止孤立节点）的有序路径为唯一拓扑来源，公开符号用 `Branch*` 区别于 `_lane/` 底座 `Lane*`。 |
| `Lane`                                     | 与主推进轴正交的并行轨道（从 `0` 起的非负整数索引），`laneGap` 为跨轴含外部标签的最小净间距。                                                                                         |
| `Progression` / `MainBranch`               | 单向无环主推进轴（`right` / `left` / `down` / `up`，`nodeGap` 为沿轴含标签最小净间距，成环或同分支重复节点报错）；可选 `mainBranch` 优先独占同一条 `lane`。                           |
| `Segment`                                  | 分支中相邻节点引用的去重有向连接段，仅产出对齐节点中心的参考折线 `points` 与 `cornerRadius`（边界裁剪与圆角绘制由 Core 负责）。                                                       |
| `MarkerBounds` / `VisualBounds`            | 节点测量严格区分 `markerBounds`（仅标记本体）与 `visualBounds`（含外部 `labels` 包络）。                                                                                              |

## 源码组织与导出

- `src/_lane/` 承载包内共享外框装配、Presentation、Frame 与 Lane Theme 机制；不作为 package subpath 导出。
- `src/branch/` 为具体图种一级 owner，通过 `./branch` 显式 subpath 公开，三包保持对称。
- 包根仅导出稳定命名空间 `LANE_NAMESPACE`、`LaneType` 与 `LaneThemeDefinition` 类型。
