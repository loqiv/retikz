---
description: '同一张图既要能静态导出，也要能在浏览器里播放和响应触发。'
keywords: 'IRAnimationTrack、IRKeyframe、时间轴与播放控制、animation、timeline animation ir、SVG、load、CSS、WAAPI、Canvas、runtime、trigger'
---

# 时间轴与播放控制

## 设计目的

同一张图既要能静态导出，也要能在浏览器里播放和响应触发。若把时钟写进图形声明，离线绘制就会依赖运行环境；因此轨道描述变化，宿主管播放，后端只负责呈现某一时刻。

## 决策

`IRAnimationTrack` 描述随时间变化的属性，`IRKeyframe` 表达轨道上的关键帧。

动画轨道是可序列化的时间到属性值的描述，与宿主事件 handler 分开。Scene 必须同时包含完整静止图；布局和包络不随播放瞬间重算。不能播放轨道不等于删去图元。

viewBox 轨道与元素属性分别属于场景根和具体图元。元素编译为 `group` 时，`opacity` 与变换轨道留在外层 `group`，绘制与描边轨道（`fill`、`stroke`、`fillOpacity`、`strokeOpacity`、`strokeWidth`、`dashOffset`、`pathDraw`）路由到几何子图元（无几何子图元时保留在 `group`），触发归属仍绑定到外层元素 id。

SVG 的 load 轨道可用内联 CSS 播放，让静态输出不依赖 JavaScript；visible、manual 与事件驱动的播放需要挂载后的宿主接线。没有播放器时仍可显示静止图。

Canvas 后端按给定时间绘制一帧，不在绘制函数中启动 rAF 或保存共享播放状态。时钟与触发由宿主管理；画出的 base 不因后端不支持某个动画而消失。

具名预设应当是返回可序列化轨道的纯工厂，而不是只在某个框架中才能执行的组件；作者可以直接组合结果或手写等价轨道。

缺省和 `load` 轨道自动播放；`manual`、`visible` 和 `{ onEvent }` 未激活时不施加轨道，保留基础图形。runtime 管理激活态和局部时间，不写入 IR。一个 id 下的非自动播放轨道共享局部时间；播放、暂停、重启、停止或跳转不改变其他 id 的进度。场景根 `viewBox` 轨道在 SVG 与 Canvas 宿主上统一支持 `load`、`manual`、`visible`（按宿主视口可见性判定）与 `{ onEvent }`（绑定到宿主元素）。

手动控制由事件上下文按 id 执行，组件外的播放句柄仍控制整图。事件命中先激活目标再调用用户回调；可见触发按图元映射到视口后的几何范围判定，无 DOM 时不自动激活。Canvas renderer 只对传入时刻求一帧。

`{ onEvent }` 仅对 Retikz 内置 `RetikzEvent` 集合承诺 SVG / Canvas 一致语义与兼容性；允许透传其他原生 DOM 事件名给 DOM 宿主，但原生事件的兼容性、跨后端差异及副作用由调用方自行负责。

动画开关是三态：未指定时跟随系统减弱动画偏好，显式 true 强制开启，false 强制关闭。React 与 Vanilla 的宿主设置使用同一优先级。

`AnimationProperty` 与 `AnimationEasing` 为封闭枚举集合，新增 `fillOpacity`、`strokeOpacity` 与 `dashOffset` 轨道属性，并在 `pathDraw` 与 `dashOffset` 同时出现时报告冲突诊断；`pathDraw` 播放完成（进度 `>= 1`）时双端统一清除虚线还原为完整实线；支持按关键帧指定缓动，SVG 与 Canvas 统一采用 Oklch 色彩插值与受约束数值域。

## 历史记录

- Kernel v0.3：分离静态轨道、后端求值、触发源和局部时钟（ADR-017、ADR-018、ADR-019、ADR-020、ADR-021、ADR-024）。
- Kernel v0.4：明确显式动画开关优先级（ADR-040）。
- Kernel v0.5：收口封闭 `AnimationProperty`/`AnimationEasing` 契约、补充 `fillOpacity`/`strokeOpacity`/`dashOffset` 与逐帧缓动，并统一 SVG/Canvas Oklch 色彩插值（ADR-074）；对齐元素绘制轨道路由、场景根 `viewBox` 触发、`pathDraw` 终态及 `RetikzEvent` 与原生 DOM 事件透传边界。
