# @retikz/link 工作指南

本文件覆盖 `packages/diagram/link/`。全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，Diagram 分组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责

`@retikz/link` 解决节点、嵌套容器与显式连接网络的结构化自动布局与避障路由问题。当前首批提供 `./flow` 流程图子入口，直接基于 Core `Node` / `Path` / `Scope`、Layout 与 Standard `Surface` / `Legend` 下沉，不再引入通用 UML 本体层；不拥有 Editor 或 renderer。

## 源码组织与导出

- `src/_link/` 承载包内共享外框装配、Presentation、Frame、Link Theme 与内部 Group 外壳辅助；不作为 package subpath 导出。
- `src/flow/` 为具体图种一级 owner，通过 `./flow` 显式 subpath 公开，三包保持对称。
- 包根仅导出稳定命名空间 `LINK_NAMESPACE`、`LinkType` 与 `LinkThemeDefinition` 类型。
