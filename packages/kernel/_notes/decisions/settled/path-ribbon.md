---
description: '流带需要表达变化的宽度、两侧边界和端帽，但不应因此另造一套路径身份、标签或渲染语义。'
keywords: 'IRPath、RibbonPathSchema、路径类型与可变宽带、path、Ribbon、IRRibbon、Path.ribbon、width、start、interpolation、arc、cap'
---

# 路径类型与可变宽带（已由 Kernel v0.6 与 Standard ADR-048 替代）

> **状态说明**：本主题记录 Kernel v0.4 确立的「Path Kind 扩展与 `kind: 'ribbon'` 可变宽带」历史设计。Kernel v0.6 已移除自定义 `Path` 扩展机制（`PathDefinition`、`kind` / `kindOptions`、`CompileOptions.paths`、`ProviderCapability.Path`），Core `Path` 回归单一强类型描边/填充原语 `IRPath`；流带能力已由 [Standard ADR-048](../../../../library/_notes/decisions/standard/v0.1/048-ribbon-composite.md) 在 `@retikz/standard/ribbon` 下作为独立 `Composite` 重新实现。

## 历史记录

- Kernel v0.4：统一路径宿主、带状轮廓、端帽与宽度分布（ADR-015、ADR-016、ADR-017、ADR-020、ADR-021、ADR-033）。
- Kernel v0.6：移除自定义 `Path` 扩展与 `kind: 'ribbon'` 路径宿主契约，流带迁由 `@retikz/standard/ribbon` 独立 `Composite` 承接。
