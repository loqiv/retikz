# @retikz/link 工作指南

本文件覆盖 `packages/diagram/link/`。全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，Diagram 分组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责

`@retikz/link` 解决节点、嵌套容器与显式连接网络的结构化自动布局与避障路由问题。当前首批提供 `./flow` 流程图子入口，直接基于 Core `Node` / `Path` / `Scope`、Layout 与 Standard `Surface` / `Legend` 下沉，不再引入通用 UML 本体层；不拥有 Editor 或 renderer。

## 领域术语与包级命名

| 术语                           | 含义与包内命名约束                                                                                                             |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `Flow`                         | Link 首批具体图种（`LinkType.Flow` / `./flow`），公开符号以 `Flow*` 命名，区别于 `_link/` 家族底座的 `Link*`。                 |
| `Group` / `GroupShell`         | `FlowGroup` 为带可见 `Surface` 外框、`caption`、`labels` 与子作用域的嵌套容器；`LinkGroupShell` 仅作内部下沉外壳，不对外暴露。 |
| `Rank`                         | 最近自动 Flow 作用域内的非负整数层级约束；`rankGap` 为相邻层最小间距、`nodeGap` 为同层相邻元素最小间距，随方向映射到物理轴。   |
| `Endpoint` / `Side` / `Anchor` | 边端点支持 `id` 简写或约束对象；`side` 仅约束落边、`anchor` 固定精确锚点且不参与分离，二者严格互斥。                           |
| `Overlap`                      | 同元素同侧多端点的落点策略（`allow` 允许重合，`separate` 分配均分槽位且不移动显式 `anchor`）。                                 |
| `Caption`                      | `Group` 外框内部标题与描述区（`side`: `'top'` / `'bottom'`），区别于贴附外框边界的 Core `labels`。                             |

## 源码组织与导出

- `src/_link/` 承载包内共享外框装配、Presentation、Frame、Link Theme 与内部 Group 外壳辅助；不作为 package subpath 导出。
- `src/flow/` 为具体图种一级 owner，通过 `./flow` 显式 subpath 公开，三包保持对称。
- 包根仅导出稳定命名空间 `LINK_NAMESPACE`、`LinkType` 与 `LinkThemeDefinition` 类型。
