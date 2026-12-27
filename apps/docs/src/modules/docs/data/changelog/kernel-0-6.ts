import type { Release } from '../types';

/** Kernel v0.6 开发中里程碑 */
export const kernelV06: Release = {
  minor: 'v0.6',
  stableDate: null,
  packages: [
    {
      pkg: '@retikz/foundation',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: '增强 CSS Color 4 颜色解析，收紧断言重载、类型工具与浅合并契约并补齐属性路径边界修复。',
        en: 'Adds CSS Color 4 alias parsing, tightens assertion overloads, type utilities, and shallow-merge contracts, and fixes color/path edge cases.',
      },
      highlights: [
        {
          label: {
            zh: 'CSS Color 4 解析与断言契约收紧',
            en: 'CSS Color 4 parsing and tightened assertion contracts',
          },
          content: {
            zh: '支持 CSS Color 4 的 `rgb`/`rgba` 与 `hsl`/`hsla` 别名语法解析；收紧标量断言重载、类型工具与浅合并契约，并修复颜色解析与属性路径边界缺陷。',
            en: 'Supports CSS Color 4 `rgb`/`rgba` and `hsl`/`hsla` alias syntax, tightens assertion overloads, type utilities, and shallow-merge contracts, and fixes color and property-path edge cases.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: 'CSS Color 4 别名解析、断言与浅合并契约收紧及边界修复',
            en: 'CSS Color 4 alias parsing, tightened assertion/merge contracts, and edge-case fixes',
          },
          items: [
            {
              label: {
                zh: '支持 CSS Color 4 颜色别名并修复颜色与属性路径边界',
                en: 'Support CSS Color 4 color aliases and fix color/property-path edge cases',
              },
              content: {
                zh: '新增 CSS Color 4 `rgb`/`rgba` 与 `hsl`/`hsla` 别名解析，并修复颜色解析与属性路径格式化边界问题。',
                en: 'Adds CSS Color 4 `rgb`/`rgba` and `hsl`/`hsla` alias parsing and fixes color parsing and property-path formatting edge cases.',
              },
            },
            {
              label: {
                zh: 'BREAKING：收紧断言重载、类型工具与浅合并契约',
                en: 'BREAKING: tighten assertion overloads, type utilities, and shallow-merge contracts',
              },
              content: {
                zh: '收紧公开断言函数重载、类型工具约束与浅合并契约，并清理内部冗余实现。',
                en: 'Tightens public assertion overloads, type utility constraints, and shallow-merge contracts while trimming internal redundancy.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/math',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: '新增 NumericRange 与旋转椭圆解析外接盒/矩形相交原语，并修复轮廓倒角、圆弧与求交边界。',
        en: 'Adds NumericRange and rotated-ellipse bounds/intersection primitives, and fixes contour chamfer, arc, and numerical edge cases.',
      },
      highlights: [
        {
          label: {
            zh: '新增 NumericRange 与旋转椭圆几何原语',
            en: 'Add NumericRange and rotated-ellipse geometry primitives',
          },
          content: {
            zh: '导出通用一维数值区间类型 `NumericRange`，并新增旋转椭圆解析外接盒与矩形相交原语；统一轮廓圆弧省略扫描方向时的默认判定并修复倒角/求交数值边界。',
            en: 'Exports the `NumericRange` 1D interval type and adds analytic rotated-ellipse bounding-box and rectangle-intersection primitives, while unifying omitted-sweep contour arc defaults and fixing chamfer/intersection edge cases.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: '新增 NumericRange 与旋转椭圆原语，修复轮廓圆弧与数值边界',
            en: 'Add NumericRange and rotated-ellipse primitives; fix contour arc and numerical edge cases',
          },
          items: [
            {
              label: {
                zh: '新增 NumericRange 与旋转椭圆外接盒/相交原语',
                en: 'Add NumericRange and rotated-ellipse bounds/intersection primitives',
              },
              content: {
                zh: '公开导出 `NumericRange` 与旋转椭圆解析外接盒、矩形相交原语供 Core 与上层包复用。',
                en: 'Exports `NumericRange` and analytic rotated-ellipse bounding-box and rectangle-intersection primitives for Core and upper-layer packages.',
              },
            },
            {
              label: {
                zh: '统一轮廓圆弧默认扫描方向并修复倒角与求交数值边界',
                en: 'Unify default contour arc sweep and fix chamfer/intersection edge cases',
              },
              content: {
                zh: '统一轮廓圆弧省略扫描方向时的默认判定，修复倒角、求交与原语数值边界并清理死代码。',
                en: 'Unifies default sweep handling for omitted-sweep contour arcs, fixes chamfer/intersection numerical boundaries, and removes dead code.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/core',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: '提供无槽位文本块测量、路径标签自动翻正与强类型参数契约，并收敛 Schema、错误码与节点圆角设计。',
        en: 'Adds slotless text-block measurement, upright path labels, and typed provider params schemas while tightening schemas, error codes, and node corner radius.',
      },
      highlights: [
        {
          label: {
            zh: '复合组件无槽位文本块测量契约（ADR-001）',
            en: 'Slotless text-block measurement contract (ADR-001)',
          },
          content: {
            zh: '公开 `measureTextBlock`、`TextBlockMeasurer`、`InputTextBlockMeasurement`、`TextBlockMetrics`、`TextBlockMeasureContext` 与 `IRTextFlow`；`CompositeLayoutContext` 新增必填 `measureTextBlock` 方法供几何求解型复合组件零副作用查询正文逻辑尺寸。',
            en: 'Exports `measureTextBlock`, `TextBlockMeasurer`, `InputTextBlockMeasurement`, `TextBlockMetrics`, `TextBlockMeasureContext`, and `IRTextFlow`, and adds required `measureTextBlock` on `CompositeLayoutContext` for side-effect-free text layout queries.',
          },
        },
        {
          label: {
            zh: '路径标签 keepUpright 自动翻正与 placePathLabel（ADR-002）',
            en: 'PathLabel keepUpright and public placePathLabel (ADR-002)',
          },
          content: {
            zh: '`PathLabel` 与 `scope.defaults.path.label` 新增默认 `true` 的 `keepUpright`，沿切向旋转且切向朝左时自动翻正 180° 并按翻正后视觉坐标系施加 `side` 偏移；公开导出原子定位函数 `placePathLabel` 与 `PlacedPathLabel`。',
            en: 'Adds `keepUpright` (default `true`) to `PathLabel` and `scope.defaults.path.label` so left-facing sloped labels flip 180° before applying `side` offsets, and exports `placePathLabel` and `PlacedPathLabel`.',
          },
        },
        {
          label: {
            zh: 'BREAKING：Schema 互斥硬化、强类型参数契约与公开面收敛',
            en: 'BREAKING: hardened schemas, typed provider params, and tightened public exports',
          },
          content: {
            zh: '节点圆角收敛至 `shape.params`；`PatternDefinition` 与 `MarkDefinition` 补齐强类型 `paramsSchema` 并双轨暴露内置 Shape/Boundary 参数；将弯曲/圆弧步骤、投影、多边形参数与动画/路径双轨 Schema 拆分为结构互斥联合；移除零抛出错误码、`PatternShapeNameSchema` 及根入口内部 Schema 导出，并补齐公开签名关联类型。',
            en: 'Consolidates node corner radius under `shape.params`; adds typed `paramsSchema` to `PatternDefinition` and `MarkDefinition`; splits bend/arc steps, projections, polygon params, and animation/path schemas into discriminated unions; removes zero-throw error codes, `PatternShapeNameSchema`, and internal root schema exports while completing exported signature types.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: '无槽位文本块测量、PathLabel keepUpright、强类型 provider params 与 Schema/导出收敛',
            en: 'Slotless text-block measurement, PathLabel keepUpright, typed provider params, and schema/export tightening',
          },
          items: [
            {
              label: {
                zh: '新增无槽位文本块测量与 PathLabel keepUpright',
                en: 'Add slotless text-block measurement and PathLabel keepUpright',
              },
              content: {
                zh: '落地 ADR-001（`measureTextBlock`、`TextBlockMeasurer`、`IRTextFlow` 与 `CompositeLayoutContext.measureTextBlock`）与 ADR-002（`PathLabel.keepUpright` 默认 `true` 与 `placePathLabel`）；同步公开 `pathLabelPositionRatioOf`、`hasNonBlankTextBlockContent`、`NodeStyleSchema`、路径步骤槽位枚举与场景几何辅助函数。',
                en: 'Implements ADR-001 (`measureTextBlock`, `TextBlockMeasurer`, `IRTextFlow`, `CompositeLayoutContext.measureTextBlock`) and ADR-002 (`PathLabel.keepUpright` default `true`, `placePathLabel`), and exports `pathLabelPositionRatioOf`, `hasNonBlankTextBlockContent`, `NodeStyleSchema`, path step slot enums, and scene geometry helpers.',
              },
            },
            {
              label: {
                zh: 'BREAKING：收敛节点圆角、强类型 provider params 与互斥 Schema',
                en: 'BREAKING: consolidate corner radius, typed provider params, and discriminated schemas',
              },
              content: {
                zh: '收敛节点圆角至 `shape.params` 并清理局部弧隐式回退；为 `PatternDefinition` / `MarkDefinition` 补齐 `paramsSchema` 并统一 `tile.background` 为底色唯一真源；硬化弯曲/圆弧步骤、动画与路径双轨 Schema；拆分元素分组与几何图元动画通道，统一节点边比例标签改用 `ShapeDefinition.computeEdgePoint`。',
                en: 'Moves node corner radius to `shape.params`; adds `paramsSchema` to `PatternDefinition`/`MarkDefinition` and unifies `tile.background`; hardens bend/arc, animation, and path schemas; splits element group vs geometry animation channels and routes edge-ratio labels through `ShapeDefinition.computeEdgePoint`.',
              },
            },
            {
              label: {
                zh: 'BREAKING：收敛根导出与错误码并打通二阶段路径诊断',
                en: 'BREAKING: tighten root exports/error codes and wire two-stage path diagnostics',
              },
              content: {
                zh: '移除零抛出公开错误码、内部 Schema 根导出与 `PatternShapeNameSchema`，补齐公开签名关联类型；打通二阶段校验路径诊断，修复节点/路径/资源/引用编译边界并支持 `inside` 放置时忽略 `pin` 引线。',
                en: 'Removes zero-throw error codes, internal root schema exports, and `PatternShapeNameSchema`; completes public signature types; wires two-stage validation path diagnostics and fixes node/path/resource/reference compile boundaries.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/reconciler',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: '接入 CompositeLayoutContext.measureTextBlock，改用真实会话提交身份并修复 Weave 增量失效边界。',
        en: 'Wires CompositeLayoutContext.measureTextBlock, adopts real session commit identities, and fixes Weave incremental invalidation edge cases.',
      },
      highlights: [
        {
          label: {
            zh: 'BREAKING：收敛根导出、错误透传与会话提交身份',
            en: 'BREAKING: tighten root exports, error pass-through, and session commit identity',
          },
          content: {
            zh: '撤销 `resolveSceneTopology` 根导出并改用真实会话提交身份，移除零抛出公开错误码与失效 replay 整块复用分支；常规编译原样透传错误并统一默认空错误详情；在 `CompositeLayoutContext` 上绑定 `measureTextBlock` 并修复 Weave 增量分组、产物与依赖失效。',
            en: 'Removes the root `resolveSceneTopology` export in favor of real session commit identities, drops zero-throw error codes and dead replay branches, passes normal compile errors through verbatim, binds `measureTextBlock` on `CompositeLayoutContext`, and fixes Weave incremental invalidation edge cases.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: '绑定 measureTextBlock、收敛导出与错误码并修复 Weave 增量失效',
            en: 'Bind measureTextBlock, tighten exports/error codes, and fix Weave invalidation',
          },
          items: [
            {
              label: {
                zh: '支持 CompositeLayoutContext.measureTextBlock 并修复增量失效',
                en: 'Bind CompositeLayoutContext.measureTextBlock and fix incremental invalidation',
              },
              content: {
                zh: '在 `CompositeLayoutContext`（含 `withScope`/`withTheme` 派生链）绑定 `measureTextBlock`；解除执行层运行时环，修复 Weave 增量分组、产物、复合探测与会话同步边界。',
                en: 'Binds `measureTextBlock` on `CompositeLayoutContext` (including derived scope/theme chains), breaks execution runtime cycles, and fixes Weave incremental grouping, artifact, probe, and session sync edge cases.',
              },
            },
            {
              label: {
                zh: 'BREAKING：移除 resolveSceneTopology 根导出与零抛出错误码',
                en: 'BREAKING: remove resolveSceneTopology root export and zero-throw error codes',
              },
              content: {
                zh: '撤销 `resolveSceneTopology` 根导出并改用真实会话提交身份；删除零抛出错误码与失效 replay 分支，常规编译原样透传错误并补齐公开签名关联类型。',
                en: 'Removes root `resolveSceneTopology` export, adopts real session commit identities, deletes zero-throw error codes and dead replay branches, passes normal compile errors through, and completes exported signature types.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/render',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: '重构 SVG 与 Canvas emit/runtime 纵向分层架构，引入 SvgOutputMode 精简离线静态导出并统一双后端水合、动画与导出契约。',
        en: 'Restructures SVG and Canvas into layered emit/runtime architectures, introduces SvgOutputMode for standalone static exports, and aligns dual-backend hydration, animation, and export contracts.',
      },
      highlights: [
        {
          label: {
            zh: 'BREAKING：以 SvgOutputMode 取代 reusePaths（ADR-003）',
            en: 'BREAKING: replace reusePaths with SvgOutputMode (ADR-003)',
          },
          content: {
            zh: "`@retikz/render/svg` 新增 `SvgOutputMode`（`Hydratable: 'hydratable'`、`Static: 'static'`）与 `SvgDocumentOptions.mode`（默认 `'hydratable'`），直接移除 `RenderToStringOptions.reusePaths`。迁移方式：离线独立导出将 `renderToSvgString(scene, { idPrefix, reusePaths: true })` 改为 `renderToSvgString(scene, { idPrefix, mode: SvgOutputMode.Static })`；需要客户端水合或保留式增量对账的调用方保持默认 `'hydratable'`。`SvgStructuralAttrs` 同步新增可选 `xmlns`。",
            en: "`@retikz/render/svg` exports `SvgOutputMode` (`Hydratable: 'hydratable'`, `Static: 'static'`) and adds `SvgDocumentOptions.mode` (default `'hydratable'`), removing `RenderToStringOptions.reusePaths`. Migration: for standalone offline exports, replace `renderToSvgString(scene, { idPrefix, reusePaths: true })` with `renderToSvgString(scene, { idPrefix, mode: SvgOutputMode.Static })`; callers needing client hydration or retained incremental reconciliation keep the default `'hydratable'`. `SvgStructuralAttrs` also adds optional `xmlns`.",
          },
        },
        {
          label: {
            zh: '全模式精简与静态独立 SVG 体积优化',
            en: 'Shared SVG trimming and static standalone optimizations',
          },
          content: {
            zh: '全模式省略非继承默认值、无描边附属 `stroke-*`、恒等变换与无冲突单行 `<tspan>`，并修复箭头坐标与防退化缩放精度；`static` 模式下 `renderToSvgString` 自动写入 `xmlns="http://www.w3.org/2000/svg"`（`buildSvgDocument` 不写入），并统一省略安全继承默认值（含 `clip-rule="nonzero"`）与无视觉描边、剥离水合与运行时交互挂点（实时模式交互轨道经 `onWarn` 降级告警）、拍平空 `<g>` 并合并单子纯变换 `<g>`、等价提升主 `font-family`，并在描述树层扩展 `<defs>`/`<use>` 路径复用至带描边路径与箭头。',
            en: 'Both modes now omit non-inherited defaults, dead `stroke-*` attributes, identity transforms, and conflict-free single-line `<tspan>` wrappers while rounding arrow transforms without collapsing small or near-1 scales. Under `static` mode, `renderToSvgString` automatically adds `xmlns="http://www.w3.org/2000/svg"` (omitted by `buildSvgDocument`), while omitting safe inherited defaults (including `clip-rule="nonzero"`) and visually invisible strokes, stripping hydration/WAAPI attributes (degrading live interactive tracks via `onWarn`), collapsing empty `<g>` wrappers and merging single-child transform-only `<g>` chains, hoisting dominant `font-family` safely, and expanding descriptor-level `<defs>`/`<use>` reuse to stroked paths and arrows.',
          },
        },
        {
          label: {
            zh: 'BREAKING：SVG / Canvas 运行时分层重构与导出契约收敛',
            en: 'BREAKING: SVG/Canvas emit/runtime restructuring and tightened public contracts',
          },
          content: {
            zh: '双后端按 `emit` 与 `runtime` 单向分层重构并引入单趟场景索引、统一保留态索引与跨后端水合恢复；移除外部自定义渲染器注册、`RenderLease`、`createHydrationController`、未收敛 `adopt`、历史告警别名、`resolveCssColor` 与 `SceneDrawOptions`；统一运行时显示尺寸配置至 `InputRenderRuntimeConfig`；Canvas 导出改用 `Uint8Array` 与格式判别联合并移除 `renderToCanvas` 无效 DPR 参数。',
            en: 'Reorganizes SVG and Canvas into layered `emit`/`runtime` modules with single-pass scene indexing, unified retained state, and cross-backend hydration recovery; removes external custom renderer registration, `RenderLease`, `createHydrationController`, `adopt`, legacy warning aliases, `resolveCssColor`, and `SceneDrawOptions`; unifies display sizing under `InputRenderRuntimeConfig`; switches Canvas exports to `Uint8Array` with discriminated format options and removes the unused DPR option from `renderToCanvas`.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: 'SvgOutputMode 静态体积优化、SVG/Canvas emit & runtime 分层重构与双后端动画/水合对齐',
            en: 'SvgOutputMode static optimizations, SVG/Canvas emit/runtime layering, and dual-backend hydration/animation alignment',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：引入 SvgOutputMode 并精简 SVG 输出体积（ADR-003）',
                en: 'BREAKING: introduce SvgOutputMode and trim SVG output size (ADR-003)',
              },
              content: {
                zh: '新增 `SvgOutputMode` 与 `SvgDocumentOptions.mode`、移除 `RenderToStringOptions.reusePaths`；落地全模式零拓扑精简与 `static` 模式独立文件优化（`xmlns`、继承默认值与无视觉描边省略、空/纯变换分组拍平、主字体提升及路径 `<use>` 复用）。',
                en: 'Adds `SvgOutputMode` and `SvgDocumentOptions.mode`, removes `RenderToStringOptions.reusePaths`, and implements shared zero-topology trimming plus `static` standalone optimizations (`xmlns`, inherited defaults/invisible stroke omission, group flattening, dominant font hoisting, and path `<use>` reuse).',
              },
            },
            {
              label: {
                zh: 'BREAKING：SVG / Canvas 分层重构、导出收敛与二进制格式统一',
                en: 'BREAKING: SVG/Canvas layered refactor, export tightening, and Uint8Array export union',
              },
              content: {
                zh: '重构双后端 `emit`/`runtime` 分层并收敛公开导出；移除自定义渲染器注册、`RenderLease`、`createHydrationController`、`adopt`、`SceneDrawOptions`、`resolveCssColor` 与零抛出错误码；统一 `InputRenderRuntimeConfig`；Canvas 导出改用 `Uint8Array` 与格式判别联合并移除 `renderToCanvas` 无效 DPR 参数；补齐根入口 `HydrationContextBuilder` 导出。',
                en: 'Restructures both backends into `emit`/`runtime` layers, trims exports, removes custom renderer registration, `RenderLease`, `createHydrationController`, `adopt`, `SceneDrawOptions`, `resolveCssColor`, and zero-throw error codes, unifies `InputRenderRuntimeConfig`, migrates Canvas export to `Uint8Array` format unions without unused DPR, and exports `HydrationContextBuilder`.',
              },
            },
            {
              label: {
                zh: '对齐双后端动画触发、命中几何、水合释放与事务回滚',
                en: 'Align dual-backend animation triggers, hit geometry, hydration lifecycle, and transaction rollback',
              },
              content: {
                zh: '对齐 Canvas 镜头触发、图片描边、`pathDraw` 终态、CSS 变量解析与动画命中几何；统一双后端水合释放、跨窗口安全、告警桥接与事件归属；修复运行时事务回滚、水合双所有权、SVG 样式所有权、阴影滤镜覆盖边界与 Canvas 命中缓存失效。',
                en: 'Aligns Canvas viewBox triggers, image strokes, `pathDraw` end states, CSS variable resolution, and animated hit geometry; unifies hydration teardown, cross-window safety, warning bridging, and event identity; fixes transaction rollback, dual-ownership hydration, SVG style ownership, shadow filter bounds, and hit cache invalidation.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/vanilla',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: 'renderToSvg 透传 output.mode，支持确定性离线静态 SVG 导出，并修复挂载销毁顺序与工厂展开边界。',
        en: 'Forwards output.mode in renderToSvg for deterministic static SVG exports and fixes mount/destroy order and factory expansion edge cases.',
      },
      highlights: [
        {
          label: {
            zh: 'renderToSvg 支持 output.mode',
            en: 'renderToSvg supports output.mode',
          },
          content: {
            zh: "`RenderToSvgOptions.output` 新增可选 `mode?: SvgOutputMode` 并透传至 `renderToSvgString`。`mode: 'static'` 下未传 `animation.enabled` 时跨环境默认启用自动播放（不跟随宿主 `prefers-reduced-motion`），显式 `enabled: false` 与 `snapshotAt` 仍按原优先级生效。",
            en: "`RenderToSvgOptions.output` adds optional `mode?: SvgOutputMode` forwarded to `renderToSvgString`. Under `mode: 'static'`, omitting `animation.enabled` deterministically defaults to autoplay independent of host `prefers-reduced-motion`, while explicit `enabled: false` and `snapshotAt` keep precedence.",
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: 'renderToSvg 支持 output.mode、补齐关联类型导出并修复挂载与去重边界',
            en: 'Add output.mode to renderToSvg, complete exported types, and fix mount/dedup edge cases',
          },
          items: [
            {
              label: {
                zh: 'renderToSvg 透传 output.mode 支持离线静态导出',
                en: 'Forward output.mode in renderToSvg for standalone static exports',
              },
              content: {
                zh: "`RenderToSvgOptions.output` 新增可选 `mode?: SvgOutputMode` 透传至 `renderToSvgString`，`mode: 'static'` 下缺省 `animation.enabled` 跨环境确定性启用自动播放。",
                en: "Adds optional `mode?: SvgOutputMode` on `RenderToSvgOptions.output` forwarded to `renderToSvgString`, with deterministic autoplay defaults in `mode: 'static'`.",
              },
            },
            {
              label: {
                zh: '修复 DOM 挂载销毁顺序、工厂展开与运行时去重并收敛错误码',
                en: 'Fix DOM mount/destroy order, factory expansion, runtime dedup, and tighten error codes',
              },
              content: {
                zh: '修复 DOM 挂载销毁顺序、工厂展开防覆写与运行时去重边界；同步删除零抛出公开错误码并补齐公开签名关联类型导出。',
                en: 'Fixes DOM mount/destroy ordering, factory expansion overwrite safety, and runtime deduplication edge cases; removes zero-throw error codes and completes exported signature types.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/react',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: '上提 Tier 2 可嵌入组件协议类型，补齐 StepLabel.keepUpright 并修复重挂载、首帧试编与事件透传边界。',
        en: 'Hoists Tier 2 embeddable component protocol types, adds StepLabel.keepUpright, and fixes remount, initial probe, and event-forwarding edge cases.',
      },
      highlights: [
        {
          label: {
            zh: 'StepLabel 支持 keepUpright 并上提 Tier 2 可嵌入协议类型',
            en: 'Support StepLabel.keepUpright and hoist Tier 2 embeddable protocol types',
          },
          content: {
            zh: '`<StepLabel>` 同步支持 `keepUpright` 透传；将 Tier 2 可嵌入组件协议类型统一上提至 `@retikz/react` 供各适配包共享，并移除退化类型 `ScopeStyleProps`。',
            en: 'Forwards `keepUpright` on `<StepLabel>`, hoists shared Tier 2 embeddable component protocol types into `@retikz/react`, and removes the degenerate `ScopeStyleProps` type.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: 'StepLabel.keepUpright、Tier 2 协议类型上提与首帧/重挂载修复',
            en: 'StepLabel.keepUpright, hoisted Tier 2 protocol types, and remount/initial-frame fixes',
          },
          items: [
            {
              label: {
                zh: '补齐 StepLabel.keepUpright 与 Tier 2 可嵌入协议类型',
                en: 'Add StepLabel.keepUpright and hoist Tier 2 embeddable protocol types',
              },
              content: {
                zh: '同步 `StepLabelProps.keepUpright` 透传（ADR-002）；将 Tier 2 可嵌入组件协议类型上提至 `@retikz/react`；移除退化类型 `ScopeStyleProps` 并补齐公开签名关联类型。',
                en: 'Adds `StepLabelProps.keepUpright` (ADR-002), hoists Tier 2 embeddable component protocol types into `@retikz/react`, removes `ScopeStyleProps`, and completes exported signature types.',
              },
            },
            {
              label: {
                zh: '修复首帧重复试编、重挂载回调与 Sugar 事件去重透传',
                en: 'Fix duplicate initial probe, remount callbacks, and Sugar event deduplication',
              },
              content: {
                zh: '移除首帧重复试编并去重透传 Sugar 事件，修复 `Layout` 重挂载回调、批量回退边界与 `Step` 弯曲判定。',
                en: 'Removes duplicate initial compilation probes, deduplicates forwarded Sugar events, and fixes `Layout` remount callbacks, batch fallback boundaries, and `Step` bend detection.',
              },
            },
          ],
        },
      ],
    },
    {
      pkg: '@retikz/tex',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: '为 createLowerTex 引入有界 LRU 缓存并隔离共享引擎宏状态，收紧 SVG 解析校验并补齐错误选项类型导出。',
        en: 'Adds a bounded LRU cache and isolated macro state to createLowerTex, tightens SVG parsing validation, and exports RetikzTexErrorOptions.',
      },
      highlights: [
        {
          label: {
            zh: 'createLowerTex 有界 LRU 缓存与宏状态隔离',
            en: 'Bounded LRU cache and macro-state isolation in createLowerTex',
          },
          content: {
            zh: '为 `createLowerTex` 引入有界 LRU 缓存并隔离共享引擎宏状态，收紧 SVG 解析校验、修复 React Hook 副作用时机并补齐根入口 `RetikzTexErrorOptions` 导出。',
            en: 'Adds a bounded LRU cache and isolated shared-engine macro state to `createLowerTex`, tightens SVG parsing validation, fixes React Hook side-effect timing, and exports `RetikzTexErrorOptions` from the root.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.1',
          date: '2026-12-27',
          summary: {
            zh: '有界 LRU 缓存、宏状态隔离、SVG 校验收紧与类型导出补齐',
            en: 'Bounded LRU cache, macro isolation, stricter SVG parsing, and type export completion',
          },
          items: [
            {
              label: {
                zh: '引入有界 LRU 缓存并隔离共享引擎宏状态',
                en: 'Add bounded LRU cache and isolate shared-engine macro state',
              },
              content: {
                zh: '`createLowerTex` 引入有界 LRU 缓存并隔离共享引擎宏状态，避免跨调用宏污染与无界内存增长。',
                en: 'Adds a bounded LRU cache and isolates shared-engine macro state in `createLowerTex` to prevent cross-call macro leaks and unbounded cache growth.',
              },
            },
            {
              label: {
                zh: '收紧 SVG 解析校验、修复 React Hook 时机并补齐导出',
                en: 'Tighten SVG parsing, fix React Hook timing, and complete exports',
              },
              content: {
                zh: '解除子域类型环、收紧 SVG 解析校验并修复 React Hook 副作用时机；复用 Core 的 `PathLineCap` / `PathLineJoin`，删除零抛出错误码并补齐根入口 `RetikzTexErrorOptions` 类型导出。',
                en: 'Breaks subdomain type cycles, tightens SVG parsing validation, fixes React Hook side-effect timing, reuses Core `PathLineCap`/`PathLineJoin`, drops zero-throw error codes, and exports `RetikzTexErrorOptions`.',
              },
            },
          ],
        },
      ],
    },
  ],
};
