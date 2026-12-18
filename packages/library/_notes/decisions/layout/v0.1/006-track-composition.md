---
description: 离散图例通过 Flex 和 TrackLayout 组合排版，移除独立轨道流计划，明确条目身份、槽位产物和注册边界。
keywords: 轨道布局、TrackLayout、TrackFlow、Flex、图例、Legend、布局组合
---

# ADR-006：以布局组合取代独立轨道流计划

- 状态：Accepted · 2026-12-15
- 局部取代 [ADR-004](./004-track-layout.md) 中纯几何入口及图例像素兼容约定，和 [Standard ADR-014](../../standard/v0.1/014-generic-legend.md) 的离散条目产物及注册约定。

## 决策

独立的数字定位计划在仓内只有离散图例消费。按 [Flutter 约束传递](https://docs.flutter.dev/ui/layout/constraints) 与 [Compose 父子分工](https://developer.android.com/develop/ui/compose/layouts/custom) 的原则，父层只排直接子项。与其维护第二套最终定位和坐标平移，不如让正文使用实际布局。原型中自然尺寸和有限宽折行正常，但最小尺寸及标签最终提案有差异；接受底层语义，不为重现旧结果扩展 Core 或 Layout。

- Layout 只公开 TrackLayout 组件路径，保留共享分组、轨宽求解、重测与槽位产物。移除 TrackFlow 纯数字测量、定位、平移和配套类型，不提供兼容别名。
- Standard 维持图例作者输入、作用域与条目身份。直接调用 Flex 列编译入口组合可选标题与非空 Track 正文，沿原路径转移子树绑定。只在两块均存在时应用标题间距。样本自然轨拉伸、标签自然轨起始对齐，正文分行独立求轨宽。连续色带不改。
- 离散图例产物保留容器、标题与正文块分配框、按作者顺序的 key/sourceIndex；不再提供逐项 geometry、sample、label，也不导出 LegendArtifactGeometry 及 schema。逐槽几何属于独立的 Track 产物，使用正文局部坐标。不能按全局产物顺序推断归属。关闭捕获不影响绘制。
- 手动编译非空离散图例需同时注册 Track；不注册时沿 Core 既有路径诊断。官方 adapter、Plot、Diagram 显式提供依赖。Plot 的 createPlotCompositeDefinitions 在 Plot、Legend 后追加 Track。调用方自行提供的样本依赖仍由调用方注册。

## 能力完备性检查

输入与自定义子项仍走同一 JSON IR 和 Core registry。Layout 不依赖 Standard，Standard 不接管布局算法。验证覆盖方向与换行、空内容、约束和裁剪、输入绑定、产物开关、手动注册与宿主接线、连续色带回归及双语文档。只持有数字的独立调用者不再受支持。
