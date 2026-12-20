---
description: 基础包统一持有与绘图领域无关的通用类型、标量与开放字符串 Schema、JSON 边界、错误基类、静态色彩原子与工作负载追踪契约。
keywords: '@retikz/foundation、RetikzError、PropertyPath、JsonValue、resolveUniqueId、createOpenStringSchema、parseStaticCssColor、compositeOpaqueColor、PerformanceTraceRecord、基础契约'
---

# 基础类型、错误与共享原语

## 设计目的

跨包复用的类型工具、结构化错误、非变换标量 Schema、JSON 校验边界、静态色彩运算、属性路径与冲突避让不应在多个领域包各自重写。将它们收敛在最底层的 `@retikz/foundation` 根入口，保证单一真源且不引入任何绘图领域语义。

## 决策

### 包边界、类型工具与结构化错误

`@retikz/foundation` 位于 Kernel 依赖链最底层，仅暴露唯一根入口、无子路径、不持有 IR、领域对象 Schema 或 Diagnostic；仅实际消费方声明直接依赖，零依赖的 `@retikz/math` 不引入 Foundation。

导出零运行时类型工具（`ValueOf`、`AssertEqual`、`OpenString`、`WithRequiredProperties`、`RequireExactlyOne`、`Awaitable`）、非空断言 `assertNonEmptyString`（可透传调用方错误）及唯一结构化错误基类 `RetikzError<TCode, TDetails>` 与 `isRetikzError`。各包各自维护单一包级 `Retikz<Pkg>Error` 与错误码枚举，保留原始 `cause` 与默认只读空 `details`，不再为细分场景派生多层错误子类。

### 非变换 Schema 与 JSON 单次校验边界

`zod` 是 `@retikz/foundation` 唯一的生产依赖。Foundation 导出不强转、不注入默认、不冻结结果的通用标量 Schema（`NonBlankStringSchema`、`PositiveNumberSchema`、`NonNegativeNumberSchema`、`PositiveIntegerSchema`、`NonNegativeIntegerSchema`、`NormalizedFractionSchema`）、开放枚举辅助 `createOpenStringSchema` 以及通用 JSON 契约（`JsonValue`、`JsonObject`、`JsonValueSchema`、`JsonObjectSchema`、`cloneAndFreezeJson`）。

外部未知输入在入口仅通过所属 owner 的精确 `SourceSchema.parse` 校验一次，不再叠加密集前置/后置 JSON 遍历器或手工剥离 `undefined`；可选 `undefined` 遵循 Zod 原生语义，内部已类型化的编译/解析通道直接信任 TypeScript 契约；`cloneAndFreezeJson` 仅用于运行时隔离与不可变输出快照边界。

### 属性路径、冲突避让、静态色彩与追踪契约

`PropertyPath = ReadonlyArray<string | number>` 是 IR 路径、诊断位置、provenance 与 Scene/patch 路径的唯一持久化结构化表示；字符串格式仅在展示或索引边界按需派生。

`resolveUniqueId(baseId, occupied)` 提供确定性的无副作用冲突避让：未被占用时返回 `baseId`，冲突时从 `:1` 起返回首个可用后缀，不修改调用方集合，供 Layout、Standard 与 Chart 共享。

静态色彩原语 `parseStaticCssColor` 与 `compositeOpaqueColor` 仅处理可静态解析的 CSS 颜色并在 sRGB 下按 `effectiveAlpha = fgAlpha * weight` 合成不透明 `#rrggbb`；动态宿主颜色（如 `currentColor`、`var()`）返回 `null`，非法输入抛出 `RetikzFoundationErrorCode.Color`。

确定性工作负载追踪在 Foundation 仅保留轻量 DTO `PerformanceTraceRecord` 与同步 `PerformanceTraceSink`；各 owner 自行定义阶段与单元词汇并隔离 sink 异常，墙钟计时留在产品契约之外。

## 历史记录

- Kernel v0.5：建立 `@retikz/foundation` 并收敛错误基类、非变换标量与 JSON Schema、静态色彩合成、结构化 `PropertyPath`、`resolveUniqueId` 与轻量工作负载追踪契约（ADR-010、ADR-023、ADR-026、ADR-032、ADR-035、ADR-079、ADR-099）。
