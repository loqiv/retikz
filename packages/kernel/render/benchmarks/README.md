# Render 性能基准

Render 基准分为**静态性能套件**（与 `core`、`vanilla` 及 [Kernel 共享整图配方](../../_benchmarks/README.md) 对齐）和**既有 Chromium 宿主渲染矩阵**两部分；所有入口统一经 `scripts/benchmarks/native-esm.ts` 加载构建后的原生 ESM `dist/` 产物（`artifact: 'native-esm'`）。

```sh
# 1. Node 静态性能套件（对齐 core/vanilla 3 列维度，支持 --memory 与路径过滤）
pnpm bench --workspace packages/kernel/render

# 2. Chromium 静态 Canvas 绘制与命中测试（DPR 1）
pnpm --filter @retikz/render exec playwright install chromium
pnpm --filter @retikz/render exec vitest bench --run --config vitest.browser.bench.config.ts benchmarks/canvas/draw.bench.ts benchmarks/canvas/hit.bench.ts

# 3. Chromium 完整宿主矩阵（含既有 full / update / draw / hit）
pnpm --filter @retikz/render bench:browser
```

命令分别串行执行；运行前先构建 `@retikz/foundation`、`@retikz/math`、`@retikz/core`、`@retikz/reconciler`、`@retikz/render` 最新 `dist/`，结束后清除本次临时构建的 `dist/` 目录。报告保存在包内 ignored 目录 `_notes/reports/benchmarks/`，不启用 CI 耗时阻断。

## 一、静态性能套件（无增量渲染）

整图静态输出复用 [Kernel 共享整图档位](../../_benchmarks/scene-scales.ts)：`100` 与 `1,000` 各预热 10 次、正式采样 100 次；`10,000` 不预热、限测 10 次；`100,000` 不预热、单次观测（`/single`，仅报告不判预算）。每次采样前对只读 `Scene` 浅拷贝以绕开 `prepareSceneContent` 的 `WeakMap` 跨样本缓存，保持冷静态调用边界。

| 目录 / 文件                                                        | 环境     | 覆盖范围                                                                                                                                                | 预算归属（[_budgets.ts](./_budgets.ts)）                                          |
| ------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [svg/string.bench.ts](./svg/string.bench.ts)                       | Node     | `renderToSvgString`：共享 5 配方 × 4 档（`hydratable`）+ `SvgOutputMode.Static`（`flow` 100/1k/10k 与空组拍平/字体提升/`<defs>/<use>` 优化专项 100/1k） | `sceneFrameBudget`（≤100: 8/16.6ms，≤1k: 50/100ms，10k: 200/500ms，100k: 仅报告） |
| [svg/document.bench.ts](./svg/document.bench.ts)                   | Node     | `buildSvgDocument`：剥离序列化的代表配方（`node`/`path`/`flow` × 100/1k/10k）、`static` 优化专项与 `snapshotAt: 100` 静态动画截帧                       | ≤100: 4/8ms，≤1k: 25/50ms，10k: 100/250ms                                         |
| [canvas/node-image.bench.ts](./canvas/node-image.bench.ts)         | Node     | `renderSceneToImage`：`sparse`/`flow` × 100/1k/10k PNG (DPR 1) + `flow` 100 的 PNG DPR 2 / JPEG / WebP 对照                                             | ≤100: 25/50ms，≤1k 或 DPR 2: 50/100ms，10k: 200/500ms                             |
| [_animation/evaluate.bench.ts](./_animation/evaluate.bench.ts)     | Node     | `evaluateTrack`（标量/贝塞尔/16 关键帧/`viewBox`/OKLCH）、`lerpColorOklch` vs 预解析插值器、`sampleAnimationTrack`                                      | 单次求值 10/50μs；离线采样 2kf 50/200μs、16kf 0.5/2ms                             |
| [_hydration/geometry.bench.ts](./_hydration/geometry.bench.ts)     | Node     | `calculateHydrationGeometry` 全树扫描 vs `geometryAtPaths` 预索引聚合（100/1k/10k 含嵌套变换与曲线）                                                    | 预索引 20/100μs；全扫 ≤100: 50/200μs，1k: 0.5/2ms，10k: 4/16.6ms                  |
| [_shared/scene-content.bench.ts](./_shared/scene-content.bench.ts) | Node     | `prepareSceneContent` 冷建索引（`node`/`flow`/动画 × 100/1k/10k）+ `resolveColor`（直通/`currentColor`/1 & 3 层 `var()`）                               | `resolveColor` 10/50μs；`prepare` ≤100: 0.1/0.5ms，1k: 1/4ms，10k: 8/16.6ms       |
| [canvas/draw.bench.ts](./canvas/draw.bench.ts)                     | Chromium | `renderToCanvas` 共享 5 配方 × 4 档（900×450 DPR 1）+ `drawScene` 裸 2D context 对照、动画截帧与 CSS `var()` 绘制                                       | `sceneFrameBudget`（同 `svg/string`）                                             |
| [canvas/hit.bench.ts](./canvas/hit.bench.ts)                       | Chromium | `hitTest`：平铺矩形 100/1k/10k + `flow` 混合流程图 100/1k（顶层/底层/未命中）及显式 `context2d` 对照                                                    | ≤1k: 1/4ms；10k: 16.6/50ms                                                        |

## 二、既有 Chromium 宿主渲染矩阵

保留原有 `svg/{full,update}.bench.ts` 与 `canvas/{full,update}.bench.ts`（`full` 首帧与 `update` 宿主快照提交对照，当前未引入增量渲染改造）。常规每场景 10 次预热、100 次正式采样；10,000 矩形仅参考（3 次无预热）。

| 场景 | 规模与变化                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 基础 | 100 / 1,000 矩形、混合矩形/椭圆/菱形；移动中间节点、单项或 10% 改色。10,000 矩形只测首帧、移动一个节点、空提交                             |
| 文本 | 短正文、折行正文、1 / 8 个标签；修改正文或单个标签，移动带 8 标签的节点                                                                    |
| 路径 | 直线、8 / 128 段折线、三次曲线、双端箭头＋标签＋标记；改一条路径的末端。另以 **1 条 1,024 指令路径** 区分单体复杂度和路径数量              |
| 分组 | 单组、多层组、父变换和固定背景锚点；叶移动、组内插入/删除、父组平移                                                                        |
| 资源 | 共享/独立渐变、最后一个渐变消费者、图案、组裁剪；更换颜色、移除最后引用、移动图案宿主、改裁剪宽度                                          |
| 混合 | 复用 [Reconciler 两层流程图](../../reconciler/benchmarks/reconcile/_workload.ts)，每 10 节点另有 12 条边；移动一个节点、10% 改色、组内插删 |
| 动画 | 固定 100 ms 采样态；改变轨道或修改无轨道的相邻节点，不测持续播放帧率                                                                       |
