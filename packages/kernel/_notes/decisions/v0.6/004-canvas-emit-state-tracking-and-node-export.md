---
description: 为 @retikz/render Canvas 2D 绘制层确立单帧上下文状态去重、按需 save/restore 隔离、纯矩形快路径与 Node 后端模块缓存策略，在不改变公开契约与增量重绘语义的前提下降低跨绑定调用开销。
keywords: drawScene、renderToCanvas、renderSceneToImage、@retikz/render/canvas、@retikz/render/canvas-node、@napi-rs/canvas、Canvas 2D 状态追踪、按需 save/restore、矩形绘制快路径、增量脏区重绘
---

# ADR-004：Canvas 2D 单帧状态追踪、按需隔离与 Node 导出热路径优化

- 状态：Accepted
- 决策日期：2026-12-28
- 关联：[Kernel v0.6 Roadmap](../../roadmaps/v0.6.md)、[Core 绘图完备设计](../../architecture/core-drawing-complete.md)、[场景表示、绘制顺序与后端边界](../settled/scene-rendering.md)

## 背景与目标

`@retikz/render` 的 Canvas 2D 绘制层同时服务浏览器 `<canvas>`（`renderToCanvas` 与保留式脏区增量重绘）及 Node 图片导出（`@retikz/render/canvas-node` 的 `renderSceneToImage`）。基准实测（10,000 节点 + 1,000 连线稀疏图）显示：`renderToCanvas` 耗时约 `24.3 ms`，而 Node 侧 `renderSceneToImage` 耗时达 `118.0 ms`，其中从 1k 到 10k 图元增量的单图元绘制斜率约为浏览器的 4.3 倍。

根本原因在于当前绘制层对每个图元均无条件执行整套上下文状态写入与栈操作：

1. **逐图元全量 `save()` / `restore()`**：即使是不含变换、裁剪、不透明度、投影、混合模式或动画的普通叶子图元，也会成对压栈与出栈整份 Canvas 2D 上下文状态。
2. **重复样式与虚线状态写入**：对颜色、线宽、线帽、拐角、虚线数组、虚线偏移与字体等呈现属性不做变更检测，连续同样式图元仍逐次写入；在 `@napi-rs/canvas` 下，每次属性赋值都会跨越 N-API 边界并在原生侧重复解析颜色串。
3. **无圆角矩形统一走通用路径构建**：简单直角矩形同样执行 `beginPath()`、建路径与通用填充/描边，额外增加跨边界调用与原生路径对象分配。
4. **Node 入口重复触发动态导入**：`renderSceneToImage` 每次调用均重新走动态 `import('@napi-rs/canvas')` 路径。

本决策旨在：

- 在严格保持现有公开 API、像素输出语义、浏览器宿主上下文隔离与 Canvas 脏区增量重绘等价性的前提下，确立 Canvas 2D 单帧绘制状态追踪、按需作用域隔离与矩形快路径的长期执行契约；
- 消除 Node 后端无谓的重复动态导入开销，同时明确暂不引入新公开持久化画布 API 或替代光栅引擎的边界。

## 决策：引入严格限定于单帧作用域的 Canvas 2D 状态镜像、按需 `save`/`restore` 与纯矩形快路径

在 `@retikz/render/canvas` 绘制层与 `@retikz/render/canvas-node` 入口中确立四项约束：

1. **单帧作用域的状态追踪（Per-Frame Ephemeral State Tracking）**：
   - 在单次 `drawScene` 绘制生命周期内维护一份与目标 `CanvasRenderingContext2D` 同步的绘制状态镜像（覆盖 `fillStyle`、`strokeStyle`、`lineWidth`、`lineCap`、`lineJoin`、`lineDash`、`lineDashOffset`、`font`、`textAlign`、`textBaseline`），仅当目标值与当前已知镜像不一致时才写入真实上下文。
   - 状态镜像严格绑定单次绘制调用，**不得跨帧、跨 `SceneCommit`（`snapshot` / `patch`）或跨 `CanvasRenderingContext2D` 持久保存**。
   - `drawScene` 外围以一次 `save()` / `restore()` 保护调用方传入的宿主上下文，单帧初始镜像全部置为未知态（首图元必写），确保退出 `drawScene` 时完全还原调用方原有上下文状态。
2. **按需作用域隔离（Scoped `save` / `restore`）**：
   - 取消对所有图元无条件执行 `save()` / `restore()`。
   - 仅当图元或子树需要修改非追踪状态或矩阵/裁剪/合成上下文（包括 `group` 变换或 `clipRef`、非零旋转椭圆、`opacity`、`fillOpacity`、`strokeOpacity`、`shadow`、`blendMode`、活跃动画轨道、路径端头箭头独立坐标系、资源画笔局部坐标或行级覆盖文本）时，才成对执行 `save()` / `restore()`。
   - 任何内部 `save()` / `restore()` 区间、离屏资源绘制或第三方上下文回调结束后，必须同步还原或失效受影响的状态镜像，确保后续图元与脏区重绘不会因陈旧镜像漏写属性。
3. **纯直角矩形绘制快路径（Direct Rect Fast-Path）**：
   - 对无圆角（`cornerRadius` 未定义或 `<= 0`）且不依赖路径上下文状态（非 `resourceRef` 渐变/图案填充或描边、无特殊 `fillRule` 语义差异）的纯色矩形，直接使用 `fillRect` / `strokeRect` 完成绘制，跳过 `beginPath()` 与路径构建；当图元无有效描边时跳过线帽、拐角与虚线状态写入。
4. **Node 后端模块加载缓存与契约边界**：
   - `@retikz/render/canvas-node` 在成功加载可选对等依赖 `@napi-rs/canvas` 后缓存模块引用，避免高频导出重复触发动态导入微任务；加载失败时**不得缓存失败结果**，保持重试与缺失对等依赖的错误诊断行为不变。
   - `renderSceneToImage` 继续保持无状态、单次独立位图与编码输出契约；暂不新增持久化 Node 画布会话 API，也不在当前阶段替换 `@napi-rs/canvas` 或引入 `resvg` / `sharp` 等新光栅化/编码依赖。

理由：

1. **同时兼顾正确性与跨环境收益**：Canvas 2D 是即时模式绘制，单帧内状态去重与按需隔离不引入任何跨帧隐藏状态，与 Canvas 运行时的脏区局部重绘（`patch`）天然正交；同时直接削减热点循环的跨绑定调用次数，Node（N-API）与浏览器（Blink）两端同步受益。
2. **以最小抽象面解决当前实测瓶颈**：不改变 `Scene` 后端中立语义、不扩张 `@retikz/render` 公开 API、不增加第三方原生依赖，避免为尚未验证的批量编码需求提前引入持久化 surface 生命周期复杂度。
3. **保留未来演进空间**：单帧绘制层优化与后续编码层（自定义 PNG 压缩等级）、多线程并发或独立原生/WebGPU 后端完全解耦，不会形成长期包袱。

## 基础数据结构与公开契约

无新增、变更、改名或删除的基础数据结构、Schema 或公开 API。

既有公开入口签名与契约保持不变：

- `@retikz/render/canvas`：`drawScene(context2d, scene, options?)`、`hitTest(scene, point, options?)`
- `@retikz/render/canvas-dom`：`renderToCanvas(canvas, scene, options?)`
- `@retikz/render/canvas-node`：`renderSceneToImage(scene, options)`
- `@retikz/render`：`createRenderTarget(...)` 及其 Canvas 会话的 `snapshot` / `patch` 提交契约

本 ADR 冻结的长期隐含运行时契约边界：

- `drawScene` 退出后必须完整还原调用方传入 `context2d` 在进入前的全部状态（包括变换矩阵、裁剪区、样式、透明度、阴影与混合模式），无论绘制正常完成还是中途抛出异常。
- 单帧状态镜像不得泄露至下一次 `drawScene` 调用或不同 `context2d` 实例（包括离屏 pattern/gradient 临时画布）。

## 行为、失败语义与兼容性

- **默认行为**：
  - 浏览器与 Node 环境下的全部图元绘制结果、阴影/混合模式/透明度叠算顺序、端头箭头独立描边样式、文本回退默认色与裁剪语义与优化前保持像素级等价；
  - Canvas 运行时的空补丁短路、脏区局部重绘与全量回退提交行为保持不变；
  - 仅在 `drawScene` 内部减少冗余的上下文状态写入、栈操作与路径构造。
- **失败与诊断**：
  - 无新增错误码或告警类型；
  - 绘制中途因缺失资源或非法输入抛错时，外层与内层作用域的 `restore()` 仍须在 `finally` 中成对执行，避免污染调用方 `context2d`；
  - `@retikz/render/canvas-node` 未安装 `@napi-rs/canvas` 或加载失败时，继续抛出既有 `RetikzRenderError`（`CanvasNode`），且不缓存失败状态。
- **兼容性 / breaking**：
  - 无破坏性变更，100% 向后兼容；
  - 仅可能影响依赖断言“每个图元必调一次 `context2d.save()` / `restore()` 或重复赋值相同 `fillStyle`”的过细实现绑定测试，此类断言不属于公开契约。
- **React / Vanilla 等价性**：
  - 不涉及 authoring API 变更；`@retikz/react` 与 `@retikz/vanilla` 均通过既有 `@retikz/render` Canvas 入口消费本次优化，两端行为完全等价。

## 实施摘要与遗留风险

- **实施摘要**：已在 `@retikz/render` 中完成单帧 Canvas 2D 状态追踪、按需 `save`/`restore` 作用域隔离、纯直角矩形 `fillRect`/`strokeRect` 快路径、纯色字符串快速跳过 CSS `var(` 扫描，以及 `@retikz/render/canvas-node` 的 `@napi-rs/canvas` 模块引用缓存（失败不缓存）；补齐全部 12 项行为契约与像素等价测试，`oxlint`、`tsc --noEmit` 与全部 51 个测试文件（597 项用例）通过，并在隔离 `benchmark` worktree 完成原生 ESM `dist/` 前后性能对比（Node 导出全部 9 项与 Chromium Canvas 绘制全部 26 项均获加速且零退化，Node `flow/1000` 消除警告）。
- **遗留风险**：
  - Node 导出中 `~9 ms` 的 900×450 画布分配与 PNG zlib 编码固定基底以及 `flow/10000`（`394.2 ms`，仍高于 `200 ms` 警告线）属于原生 CPU 光栅化与压缩成本，未在本次纯 JS 绘制层优化范围内解决；
  - 后续若需进一步压低 Node 导出耗时，可独立评估低压缩率 PNG 编码器、批量可复用 surface 或 `SVG -> resvg` 路线。
