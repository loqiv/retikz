# @retikz/render 工作指南

本文件只写 `@retikz/render` 包内特有规则。全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，kernel 组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责契约

- **解决的问题**：把同一份 Core Scene 一致地执行为 SVG、Canvas 或 Node Canvas，并提供 adapter 可复用的 hydration 与 animation 执行底座
- **拥有的契约**：Scene 到后端产物的 emitter、图元身份到宿主对象的绑定、补丁应用、运行时已提交帧、内部渲染执行器与修订一致性校验、session materialization、后端资源与 id 映射、Canvas hit-test、SVG descriptor / serialization、hydration controller 和跨后端 animation runtime
- **不拥有的能力**：Core IR / schema、IR → Scene 编译、layout / anchor / bbox 语义、Plot / Data 领域规则、React / Vanilla 组件 API、业务 selection / tooltip 状态
- **输入与输出**：静态入口接收已编译 Scene，运行时接收 Reconciler 的 `SceneCommit` 和宿主配置，输出 SVG descriptor / string、Canvas 绘制结果、image bytes 或 hydration / animation controller；不反向改写 IR
- **缺口流向**：后端中立语义缺口先补 `@retikz/core`；通用纯几何下沉 `@retikz/math`；宿主生命周期与 UI 状态上移 React / Vanilla adapter；单后端优化可留本包，但不得改变 Scene 含义

## 领域术语与包级命名

| 术语                                     | 含义与包内命名约束                                                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `RenderMode` / `RendererHost`            | 后端模式枚举（`Svg` / `Canvas`）与对应宿主 DOM 元素联合（`SVGSVGElement \| HTMLCanvasElement`）                   |
| `RenderTarget`                           | 面向 Reconciler 的单宿主事务提交目标，按后端模式装配并暴露提交协议与只读状态读取                                  |
| `RendererExecutor` / `RendererReceipt`   | 共享执行器状态机（`live` / `disposing` / `disposed`）负责修订一致性校验，各后端提交后仅回传轻量 `RendererReceipt` |
| `PreparedSceneFrame`                     | 候选帧事务句柄，在正式落盘至已提交运行时快照前支持变更遍历、提交与回滚                                            |
| `HydrationController` / `AnimationClock` | 前者为跨后端事件水合控制器（按 `registration` 升序合并处理器），后者为帧驱动画布共享的虚拟动画时钟                |

## 入口与模块边界

- 根入口 `.`（`@retikz/render`）统一暴露跨后端公共运行时、错误类、trace 常量、hydration 与 animation 公开契约；`src/_shared/`、`src/_animation/`、`src/_hydration/` 与 `src/_runtime/` 为跨后端包内底座，不作为包外子路径，对外公共面在 `src/index.ts` 集中裁剪；`src/target.ts` 负责按模式装配各后端运行时执行器。
- **未来后端演进约定（含 WebGPU）**：后端按纵向域组织（`src/svg/`、`src/canvas/`、未来 `src/webgpu/`），内部统一区分无状态基础层 `emit/` 与保留态/帧驱动调度层 `runtime/`，并按两类执行模型复现——**保留模式 DOM**（SVG）与**帧驱动画布**（Canvas 2D / WebGPU）：
  - `_shared/`、`_animation/`、`_hydration/`、`_runtime/` 承载跨后端通用能力及帧驱动画布（Canvas + WebGPU）共享的虚拟时钟、事件触发器、水合上下文与运行时协议底座，不得依赖单后端实现细节（禁止引用 SVG DOM / WAAPI、`getAnimations()` 或 Canvas 2D API）。
  - 单后端专属机制（如 SVG WAAPI 绑定 `svg/runtime/animation/waapi.ts`、SVG `getAnimations()` 查询、Canvas 2D 位图缓存等）留在对应 `<backend>/emit/` 或 `<backend>/runtime/` 目录。
- `./svg`（`src/svg/index.ts`）仅转出 `svg/emit/`（Scene → SvgNode / string），不访问 React 或 `svg/runtime/`。
- `./canvas`（`src/canvas/index.ts`）仅转出 `canvas/emit/`（使用宿主传入的 2D context 绘制 Scene 和执行命中测试，不建立平行 scene graph）；`./canvas-dom`（`src/canvas/dom.ts`）负责 HTML 画布适配，`./canvas-node`（`src/canvas/node.ts`）负责 Node 图片导出。
- 两个画布适配文件单向依赖 `canvas/emit/`，彼此不引用；`canvas/emit/` 不引用或转导出任一适配层或 `canvas/runtime/`。
- `_hydration` 负责定位、事件绑定、几何聚合、帧驱动画布事件触发器和 context/controller 机制，不定义产品级交互状态机。
- `_animation` 负责时间求值、easing、虚拟时钟与执行控制，不拥有动画 authoring DSL、Core animation schema 或单后端 DOM 绑定。
- `_runtime` 与 `target.ts` 负责 Reconciler 帧适配、执行器协议、共享水合/清理/动画 diff 与单目标提交接线，不拥有 Core 编译或 adapter 宿主生命周期。
- 各后端对同一 Scene 能力要么等价实现，要么明确诊断或记录支持边界，不能静默改写语义。

## 验证

结构化改动后至少运行：

```bash
pnpm --filter @retikz/render exec oxlint . --fix
pnpm --filter @retikz/render exec tsc --noEmit
pnpm --filter @retikz/render test:changed
```
