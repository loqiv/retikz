# @retikz/extension

- 使命：提供可选的官方 Core 绘图 Definition 与 provider 实现
- 拥有：节点形状、连接面、箭头、路径标记、裁剪、填充图案、动画效果工厂、Ribbon 的实现、参数 schema、类型、名称集合与 Ribbon profile 契约
- 不拥有：Core registry / compile 机制、Tier 2 composite、Layout、adapter、renderer
- 输入输出：消费公开 Core 契约，导出可显式注入的 Definition 或 provider contribution；不自动注册
- 依赖：仅使用 Core、Foundation、Math 与必要 schema 底座，不依赖 Standard 或 Layout
- 公共入口：只有 `@retikz/extension` 根入口，具名导出；不发布能力子路径或旧名别名
- 缺口流向：通用扩展机制归 Core，Tier 2 绘图组合归 Standard，排版归 Layout，宿主接线归 adapter

## 领域术语与包级命名

| 术语                         | 含义与包内命名约束                                                                                                                                                |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Shape` vs `Boundary`        | `Shape` 为节点轮廓图形（目录 `src/node-shape/`，导出符号统一用 `Shape` 而非 `NodeShape`）；`Boundary` 为连线停靠边界（如 `cardinal` / `capsule` / `sidePorts`）。 |
| `Arrow` vs `Mark`            | `Arrow` 仅用于路径起终端点，`Mark` 仅用于路径沿线标记，两者不可混称。                                                                                             |
| `Clip` vs `Pattern`          | `Clip` 负责区域裁剪轮廓，`Pattern` 负责可平铺填充图案，分属独立能力族。                                                                                           |
| `Ribbon`                     | 名称固定为 `'ribbon'` 的流带路径扩展，支持 `centerline` 与 `boundary` 两种 `RibbonMode`。                                                                         |
| `WidthProfile` / `RibbonCap` | `WidthProfile` 为流带沿中心线的宽度采样曲线（内置 `bulge`）；`RibbonCap` 为起终点封口几何（内置 `butt` / `square` / `round` / `arc`）。                           |
