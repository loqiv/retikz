# @retikz/render 工作指南

本文件只写 `@retikz/render` 包内特有规则。全仓通用规则见根 [`AGENTS.md`](../../../AGENTS.md)，kernel 组规则见 [`../AGENTS.md`](../AGENTS.md)。

## 包职责契约

- **解决的问题**：把同一份 Core Scene 一致地执行为 SVG、Canvas 或 Node Canvas，并提供 adapter 可复用的 hydration 与 animation 执行底座
- **拥有的契约**：Scene 到后端产物的 emitter、图元身份到宿主对象的绑定、补丁应用、运行时已提交帧、后端版本回执 `RendererReceipt` 与校验、session materialization、后端资源与 id 映射、Canvas hit-test、SVG descriptor / serialization、hydration controller 和跨后端 animation runtime
- **不拥有的能力**：Core IR / schema、IR → Scene 编译、layout / anchor / bbox 语义、Plot / Data 领域规则、React / Vanilla 组件 API、业务 selection / tooltip 状态
- **输入与输出**：静态入口接收已编译 Scene，运行时接收 Reconciler 的 `SceneCommit` 和宿主配置，输出 SVG descriptor / string、Canvas 绘制结果、image bytes 或 hydration / animation controller；不反向改写 IR
- **缺口流向**：后端中立语义缺口先补 `@retikz/core`；通用纯几何下沉 `@retikz/math`；宿主生命周期与 UI 状态上移 React / Vanilla adapter；单后端优化可留本包，但不得改变 Scene 含义

## 入口与模块边界

- 根入口 `.`（`@retikz/render`）统一暴露跨后端公共运行时、错误类、trace 常量、hydration 与 animation 公开契约；`src/_animation/index.ts`、`src/_hydration/index.ts` 与 `src/runtime/index.ts` 为包内 owner barrel，不作为包外子路径，对外公共面在 `src/index.ts` 集中裁剪。
- **未来后端演进约定（含 WebGPU）**：后端按两类执行模型组织——**保留模式 DOM**（SVG）与**帧驱动画布**（Canvas 2D，以及未来计划支持的 WebGPU）。划分文件归属时须考虑 WebGPU 复用与隔离：
  - `_shared/`、`_animation/`、`_hydration/` 承载三后端通用能力及帧驱动画布（Canvas + WebGPU）共享的虚拟时钟、事件/可见性触发器与水合上下文底座，不得依赖单后端实现细节（禁止引用 SVG DOM / WAAPI、`getAnimations()` 或 Canvas 2D API）。
  - 单后端专属机制（如 SVG WAAPI 绑定 `runtime/svg/waapi.ts`、SVG `getAnimations()` 查询、Canvas 2D 位图缓存等）留在对应 `svg/`、`canvas/` 或 `runtime/<backend>/` 目录。
- `./svg` 只负责 Scene → SvgNode / string，不访问 React。
- `./canvas` 使用宿主传入的 2D context 绘制 Scene 和执行命中测试，不建立平行 scene graph。`./canvas-dom` 负责 HTML 画布适配，`./canvas-node` 负责 Node 图片导出。
- 两个适配层单向依赖 Canvas 核心，彼此不引用；核心不引用或转导出任一适配层。
- `_hydration` 负责定位、事件绑定、几何聚合、帧驱动画布触发器和 context/controller 机制，不定义产品级交互状态机。
- `_animation` 负责时间求值、easing、虚拟时钟与执行控制，不拥有动画 authoring DSL、Core animation schema 或单后端 DOM 绑定。
- `runtime` 应用 Reconciler 生成的补丁，校验后端回执后发布完整帧；负责 renderer Definition 与单目标提交接线，不拥有 Core 编译或 adapter 宿主生命周期。
- 各后端对同一 Scene 能力要么等价实现，要么明确诊断或记录支持边界，不能静默改写语义。

## 验证

结构化改动后至少运行：

```bash
pnpm --filter @retikz/render exec oxlint . --fix
pnpm --filter @retikz/render exec tsc --noEmit
pnpm --filter @retikz/render test:changed
```
