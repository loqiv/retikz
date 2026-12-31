# @retikz/layout 工作指南

全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，分组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责契约

- **解决的问题**：提供宿主无关的领域无关容器排版、约束求解、placement、artifact
- **拥有的契约**：Flex / Grid / Overlay / Track schema、Definition、solver、factory、artifact；作者 API 和稳定组合原语仅通过包根入口公开
- **不拥有的能力**：Core proposal / probe / replay 协议、renderer、算法布局、GraphModel、领域解析、React / Vanilla 生命周期
- **输入与输出**：接收 JSON-safe Layout IR 与 Core layout-aware context，输出普通 Core Scene contribution 和 typed artifact
- **缺口流向**：通用执行协议进入 Core；数学底座进入 Math；authoring 进入对应 adapter；领域模型进入消费包；算法布局进入独立算法能力

## 领域术语与包级命名

| 术语                       | 含义与包内命名约束                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LayoutType`               | 四类容器：`flex`（一维弹性）、`grid`（二维网格）、`overlay`（共享区域叠放）、`track`（多槽条目流），统一归属 `LAYOUT_NAMESPACE = 'layout'`。                                                      |
| `Track` vs `Slot`          | `Track` 为 Grid 行列与 `TrackLayout` 共用的轨道尺寸规格（`fixed` / `content` / `fraction` / `minmax`）；`Slot` 为 `TrackLayout` 条目内的单槽位，配合 `trackScope`（`uniform` / `per-line`）对齐。 |
| `Bounds`（四类边界）       | 严格区分 `slotBounds`（父分配净槽位）、`marginBounds`（外扩 `margin`）、`allocationBounds`（平移后占位）与 `visualBounds`（保守视觉外框）。                                                       |
| `SizeParticipation`        | `OverlayLayout` 子项专有字段（`include` / `exclude`），控制子项是否计入容器固有尺寸。                                                                                                             |
| `Numeric Group` / `Guides` | `calculateFlexLayout` / `calculateGridLayout` 为跨包纯数值分组求解入口（不直接产出图元）；`LayoutGuides`（`scope`: `self` / `subtree`）仅在编译期叠加调试辅助线。                                 |

## 约束

- canonical namespace 仅为 `layout`
- 根入口除作者 API 外只导出跨 owner 稳定的无副作用组合能力，不导出私有中间状态或缓存
- 第三方布局继续使用 Core CompositeDefinition，不建立 Layout 专用 registry

## CLI 题库

- [排版题](tasks/)检验内容尺寸与换行、网格跨行跨列、叠放定位和缺项时的共享列对齐。按成图验收间距、边界与可读性，接受等价的 Core 手排。
- 分别记录 Skill 查阅、Schema 查询和最终 IR 中的容器类型。采用率按最终 IR 使用 Layout 的题数占可评题数计算，与首图、终图通过率分开报告。
