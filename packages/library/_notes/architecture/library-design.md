# Library 能力库设计

> **状态：长期分组边界已确认。** Library 是面向 Kernel 各层公开扩展点的官方可选扩展库分组：已交付 `Standard`、`Extension` 与 `Layout`（输入侧），并规划交互侧 `Widgets` 与渲染/输出侧静态格式导出。
>
> 关联：[`../../AGENTS.md`](../../AGENTS.md) · [`Standard 拓展库设计`](./standard-library-design.md) · [`Layout 布局库设计`](./layout-library-design.md) · [`能力完备性与模块边界`](../../../../notes/architecture/capability-design.md) · [`静态格式导出讨论记录`](../../../../notes/architecture/export-design.md)
>
> 规划中：[Widgets · 图内交互部件](./widgets-library-design.md)（待 Kernel 交互能力就绪）、[Export · 静态格式导出](../../../../notes/architecture/export-design.md)（如 `@retikz/ooxml`、`@retikz/pdf`，待 Kernel v0.6 `Scene.tokens` 与 `resolveSceneTokens` 稳定），均不属于当前已交付的包。

---

## 定位

Library 是 Retikz 面向 Kernel 各层公开扩展点的官方可选扩展库分组。它不替代 Core 的 IR、definition / registry、compile 与 Scene，也不替代 `@retikz/render` 作为第一支持的完整功能渲染器，而是通过 Kernel 公开契约提供可独立安装、去领域化且跨领域复用的官方扩展能力。

Library 不以“所有通用代码”作为收纳标准。进入本组的能力必须移除 Plot、Table、Graph、Flow、Workspace 等领域词汇后仍成立，拥有明确输入输出与扩展闭环，并且不会迫使 Kernel 反向依赖可选包。

## 能力划分

### 输入侧能力（已交付）

#### Standard · 标准包

Standard 提供通用 Tier 2 绘图 composite 与动画效果纯工厂，通过 Core 的 Definition、registry 与 lowering 主链接入。

Standard 不拥有排版 solver 或 Layout artifact。Standard composite 需要排版时，以普通消费方身份组合 Layout 的公开能力。

#### Extension · 拓展包

Extension 提供节点形状、箭头、裁剪与 Ribbon 等官方 Core provider 实现，包含实现所需的参数 schema 与类型。唯一公开入口为 `@retikz/extension`；作者显式注入定义，不进行全局注册。Extension 不依赖 Standard、Layout 或宿主 adapter。

#### Layout · 布局包

Layout 纵向提供领域无关的容器排版模型、约束求解、placement、overflow / clip、artifact 与跨宿主 authoring。Flex、Grid、Overlay 等布局共享同一 Core proposal / probe / replay 底座，但拥有独立于 Standard 的发布与演进节奏。

Layout 不拥有 Tree、Layered、Force、UML 自动排布、GraphModel、rank、port constraint、edge routing 或碰撞避让。这些能力依赖关系图与领域约束，属于算法布局及其领域 owner。

### 渲染 / 输出侧能力（规划中）

#### Export · 静态格式导出

静态格式导出包（规划首期为 `@retikz/ooxml`、`@retikz/pdf`）作为渲染/输出侧的可选拓展，单向消费 Kernel 公开的 `Scene` 与 Token 物化契约，将任意领域产出转换为目标静态交付格式。

`@retikz/render` 是第一支持的完整功能渲染器（覆盖实时绘制、增量更新、水合与交互动画）；导出包只面向对应静态格式支持 `Scene` 的能力子集（不承载交互、水合或增量运行时），因此**不依赖 `@retikz/render`**，按格式拆分为独立包与独立 release group，不合并为单一导出总包。详见[静态格式导出讨论记录](../../../../notes/architecture/export-design.md)。

## 依赖方向

```text
Core / Math / Foundation
  ▲                    ▲
  │                    │
Layout            Export（规划中，仅消费 Scene）
  ▲                    ▲
  ├───────────────┐    │
  │               │    └── 宿主 / CLI 按需组装（领域包与输入侧不得依赖）
Standard       Graph / Plot / Table / 其它领域包
  ▲
  └───────────────领域包按需直接消费
```

- Layout 不依赖 Standard 或领域包
- Extension 只依赖 Core / Math / Foundation 与必要 schema 底座；Standard 和领域包直接从其根入口消费
- Standard 可以消费 Layout，但 Layout 不反向消费 Standard
- 领域包分别声明实际使用的 Layout 与 Standard 依赖，不通过任一非 owner barrel 转手导出
- Export（规划中）只单向依赖 Core / Math / Foundation 等 `Scene` 相关底座，不依赖 `@retikz/render`、Library 输入侧包或领域包；Kernel、Library 输入侧与领域包亦不得反向依赖任何导出包
- React / Vanilla adapter 只消费对应宿主无关包与 Kernel adapter，不复制 schema、solver、lowering 或 artifact

## 公共能力与扩展

Library 的官方内置能力必须与第三方实现复用同一 Core 扩展主链；不得建立 Library 私有全局注册、平行 Scene、renderer 分支或 import 副作用。含持久化语义的 Tier 2 输入保持 JSON-safe，直接 IR、React 与 Vanilla 对同一语义生成等价的 canonical 输入。

Standard 与 Layout 可以共享 Core / Math / Foundation 的原子契约，但不得以跨包复用为由复制 owner 的 schema 或内部算法。确需跨包组合时，由 owner 提供最小、稳定、可诊断的公共 capability。

## 文档与发布

文档站以 Library 为顶级模块，依次展示 `Standard · 标准包`、`Extension · 拓展包` 与 `Layout · 布局包`。各组独立维护简介、能力、参考和更新日志。

Standard、Extension 与 Layout 使用独立 release group 和版本节奏。跨组依赖通过正常 package dependency 表达，不建立 lockstep；breaking owner 迁移由后继 ADR 接管现行契约。

## 非目标

- 自动装配所有 Core 扩展或将其加入 Core 默认内置集合
- 让 Standard、Layout 或导出包成为 Core、`@retikz/render` 或 adapter 的默认依赖
- 用静态导出包替代 `@retikz/render` 的完整运行时渲染、增量更新或交互能力
- 在 Library 中保存数据、图表、表格、图关系或编辑器状态
- 建立万能 Layout registry、算法布局总包、单一导出总包或 renderer 回读测量旁路
- 通过兼容 re-export、双 namespace 或复制实现维持两个能力 owner
