# @retikz/lane 工作指南

本文件覆盖 `packages/diagram/lane/`。全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，Diagram 分组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责

`@retikz/lane` 解决沿单向主推进轴（拓扑序、步序、阶段或时间刻度）× 并行轨道（Lanes）排布结构化图示的问题。当前首批提供 `./branch` 分支图子入口，直接基于 Core `Node` / `Path`、Layout 与 Standard `Surface` / `Legend` 下沉，不拥有通用图分层布局、Editor 或 renderer。

## 源码组织与导出

- `src/_lane/` 承载包内共享外框装配、Presentation、Frame 与 Lane Theme 机制；不作为 package subpath 导出。
- `src/branch/` 为具体图种一级 owner，通过 `./branch` 显式 subpath 公开，三包保持对称。
- 包根仅导出稳定命名空间 `LANE_NAMESPACE`、`LaneType` 与 `LaneThemeDefinition` 类型。
