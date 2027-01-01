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
        zh: '完善 CSS Color 4 颜色解析（含 oklch 与现代空格语法），新增 DeepReadonly 并收紧断言重载、类型工具与浅合并契约。',
        en: 'Expands CSS Color 4 parsing (including oklch and modern space syntax), adds DeepReadonly, and tightens assertion overloads, type utilities, and shallow-merge contracts.',
      },
      highlights: [
        {
          label: {
            zh: 'CSS Color 4 颜色解析（含 oklch 与现代空格语法）与 DeepReadonly',
            en: 'CSS Color 4 parsing (oklch & modern space syntax) and DeepReadonly',
          },
          content: {
            zh: '`parseStaticCssColor` 支持 `oklch(...)`、现代空格 `rgb`/`rgba`/`hsl`/`hsla` 混用单位与 `none` 分量；新增递归只读类型 `DeepReadonly<T>`，并收紧标量断言重载、类型工具与浅合并契约。',
            en: '`parseStaticCssColor` now supports `oklch(...)` plus modern space-separated `rgb`/`rgba`/`hsl`/`hsla` mixed units and `none` components; adds `DeepReadonly<T>` and tightens assertion overloads, type utilities, and shallow-merge contracts.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: '随 Kernel 0.6.0-alpha.3 同步版本',
            en: 'Lockstep version bump with Kernel 0.6.0-alpha.3',
          },
          items: [
            {
              label: {
                zh: '随 Kernel 组同步发布',
                en: 'Lockstep release with Kernel group',
              },
              content: {
                zh: '随 Kernel `0.6.0-alpha.3` 同步版本，无公开 API 变更。',
                en: 'Lockstep version bump with Kernel `0.6.0-alpha.3` with no public API changes.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: '支持 CSS Color 4 oklch 与现代空格语法解析，新增 DeepReadonly 类型工具',
            en: 'Add CSS Color 4 oklch and modern space-syntax parsing plus DeepReadonly utility type',
          },
          items: [
            {
              label: {
                zh: 'parseStaticCssColor 支持 oklch(...) 与现代空格颜色语法',
                en: 'Support oklch(...) and modern space color syntax in parseStaticCssColor',
              },
              content: {
                zh: '补齐 CSS Color 4 `oklch(L C H [/ a])` 解析（超 sRGB 色域夹紧至 `[0, 1]`），扩展现代空格 `rgb`/`rgba`/`hsl`/`hsla` 混用单位与 `none` 分量，旧逗号语法保持严格校验。',
                en: 'Adds CSS Color 4 `oklch(L C H [/ a])` parsing (clamping out-of-sRGB channels to `[0, 1]`) and modern space-separated `rgb`/`rgba`/`hsl`/`hsla` mixed units and `none` components while keeping legacy comma syntax strictly validated.',
              },
            },
            {
              label: {
                zh: '新增递归只读类型 DeepReadonly<T>',
                en: 'Add recursive readonly utility type DeepReadonly<T>',
              },
              content: {
                zh: '公开导出支持对象、数组、元组及 `Map`/`Set` 的递归只读工具类型 `DeepReadonly<T>`。',
                en: 'Exports recursive `DeepReadonly<T>` covering objects, arrays, tuples, `Map`, and `Set`.',
              },
            },
          ],
        },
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
        zh: '新增二维曲线插值与阶梯展开、vector2.toAngleDegrees、NumericRange 与旋转椭圆解析原语，并修复轮廓圆弧与数值边界。',
        en: 'Adds 2D curve interpolation and step expansion, vector2.toAngleDegrees, NumericRange, and rotated-ellipse primitives, while fixing contour arc and numerical edge cases.',
      },
      highlights: [
        {
          label: {
            zh: '新增二维曲线插值/阶梯展开与几何原语',
            en: 'Add 2D curve interpolation/step expansion and geometry primitives',
          },
          content: {
            zh: '下沉 `CurveInterpolation`、`InterpolatedCurveStep`、`expandStepPoints`、`cardinalToCubic`、`basisToSteps`、`monotoneToCubic`、`naturalToCubic` 与 `interpolate` 供跨包复用；新增 `vector2.toAngleDegrees`、`NumericRange` 及旋转椭圆解析外接盒/相交原语。',
            en: 'Adds reusable `CurveInterpolation`, `InterpolatedCurveStep`, `expandStepPoints`, `cardinalToCubic`, `basisToSteps`, `monotoneToCubic`, `naturalToCubic`, and `interpolate` algorithms alongside `vector2.toAngleDegrees`, `NumericRange`, and rotated-ellipse bounds/intersection primitives.',
          },
        },
      ],
      subVersions: [
        {
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: 'curveMetrics.parameterAt 改用区间保护牛顿迭代提升弧长反解性能',
            en: 'Optimize curveMetrics.parameterAt with bracketed Newton iteration',
          },
          items: [
            {
              label: {
                zh: '优化 curveMetrics.parameterAt 弧长反解性能',
                en: 'Optimize arc-length inversion in curveMetrics.parameterAt',
              },
              content: {
                zh: '将弧长反解由纯二分升级为无闭包三次贝塞尔快路径与带区间保护的牛顿迭代（奇点或越界时自动退回二分），保持公开签名与单调/互逆语义不变。',
                en: 'Upgrades arc-length inversion from pure bisection to a closure-free cubic fast-path with bracketed Newton iteration (falling back to bisection on singularities or out-of-bracket steps) while preserving public signatures and monotonicity.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: '下沉二维曲线插值与阶梯展开算法并新增 vector2.toAngleDegrees',
            en: 'Add 2D curve interpolation/step expansion algorithms and vector2.toAngleDegrees',
          },
          items: [
            {
              label: {
                zh: '新增二维曲线插值与阶梯展开算法',
                en: 'Add 2D curve interpolation and step expansion algorithms',
              },
              content: {
                zh: '公开 `CurveInterpolation` 枚举常量、`InterpolatedCurveStep` 类型及 `expandStepPoints`、`cardinalToCubic`、`basisToSteps`、`monotoneToCubic`、`naturalToCubic`、`interpolate` 纯几何函数。',
                en: 'Exports `CurveInterpolation`, `InterpolatedCurveStep`, `expandStepPoints`, `cardinalToCubic`, `basisToSteps`, `monotoneToCubic`, `naturalToCubic`, and `interpolate` pure geometry functions.',
              },
            },
            {
              label: {
                zh: '新增 vector2.toAngleDegrees 角度换算原语',
                en: 'Add vector2.toAngleDegrees angle conversion primitive',
              },
              content: {
                zh: '与 `vector2.fromAngleDegrees` 成对提供屏幕坐标系角度换算（返回 `(-180, 180]` 度）。',
                en: 'Pairs with `vector2.fromAngleDegrees` to compute screen-space vector angles in `(-180, 180]` degrees.',
              },
            },
          ],
        },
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
        zh: '落地全局 Theme/Token/Defaults/Classes 样式体系与复合默认通道，提供无槽位文本块测量与路径标签自动翻正，并收敛公开导出与 Schema 契约。',
        en: 'Introduces the global Theme/Token/Defaults/Classes style system and composite default channels alongside slotless text-block measurement, upright path labels, and tightened exports/schemas.',
      },
      highlights: [
        {
          label: {
            zh: 'BREAKING：全局 Theme、抽象 Token、$token 引用与 Defaults/Classes 体系（ADR-005 ~ ADR-008）',
            en: 'BREAKING: global Theme, abstract Tokens, $token refs, and Defaults/Classes system (ADR-005 ~ ADR-008)',
          },
          content: {
            zh: '确立 `IRScene.theme = { name?, mode?, tokens?, dark?, defaults?, classes? }` 单一顶层视觉入口与 7 大闭合抽象 Token 域，落地 `$color.*` / `$palette.*` / `$spacing.*` / `$radius.*` / `$stroke.*` / `$font.*` / `$shadow.*` 点分引用与排 `$` 校验、`theme.defaults`（含 `position` 与 `path.mark` 通道）、`theme.classes`、元素 `class` 及 `"namespace:type"` 复合默认通道（`CompositeDefinition.defaultsSchema`）。同步移除 `IRScope.theme`、`withTheme`、裸 `ShadowPreset`、`PresetDropShadowSchema`、`CoreSemanticColors`、`CanonicalThemeColors`、`ThemeTokenOverrides` 与 `MergedScopeDefaults`。',
            en: 'Establishes `IRScene.theme = { name?, mode?, tokens?, dark?, defaults?, classes? }` as the single top-level visual entry with 7 closed abstract token domains, `$token` dot-path references with `$`-guard validation, `theme.defaults` (including `position` and `path.mark`), `theme.classes`, element `class`, and `"namespace:type"` composite default channels (`CompositeDefinition.defaultsSchema`). Removes `IRScope.theme`, `withTheme`, bare `ShadowPreset`, `PresetDropShadowSchema`, `CoreSemanticColors`, `CanonicalThemeColors`, `ThemeTokenOverrides`, and `MergedScopeDefaults`.',
          },
        },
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
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: 'BREAKING：移除自定义 Path 扩展与 BoundaryLabelSchema，新增 NonZeroVector2Schema 并优化 Path 编译管线',
            en: 'BREAKING: remove custom Path extensions and BoundaryLabelSchema; add NonZeroVector2Schema and optimize Path compilation',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：移除自定义 Path 扩展机制并收回 BoundaryLabelSchema',
                en: 'BREAKING: remove custom Path extension system and retract BoundaryLabelSchema',
              },
              content: {
                zh: '移除 `PathDefinition`、`definePath`、`kind` / `kindOptions`、`ProviderCapability.Path`、`BuiltinPath` 及 `BoundaryLabelSchema` 公开导出；`Path` 回归单一强类型 `IRPath` 并拍平 `compile/path` 为与 Node/Scope 同构的单层 `layout`/`emit` 契约。迁移：流带请改用 `@retikz/standard/ribbon` 独立 `Composite`。',
                en: 'Removes `PathDefinition`, `definePath`, `kind`/`kindOptions`, `ProviderCapability.Path`, `BuiltinPath`, and `BoundaryLabelSchema`; simplifies `Path` to a single strongly typed `IRPath` with flattened `layout`/`emit` stages matching Node/Scope. Migration: use the standalone `@retikz/standard/ribbon` composite for ribbons.',
              },
            },
            {
              label: {
                zh: '新增 NonZeroVector2Schema 并优化 Path 编译管线与桶边界',
                en: 'Add NonZeroVector2Schema and optimize Path compilation pipeline',
              },
              content: {
                zh: '公开导出 `NonZeroVector2Schema` 非零二维向量 Schema 供上层方向/切线契约复用；移除 `CompiledPathLayout` WeakMap 验真与逐点冻结，按需推进端点接触缩短并优化无步骤标签槽位分配。',
                en: 'Exports `NonZeroVector2Schema` for non-zero 2D direction/tangent vectors; removes `CompiledPathLayout` WeakMap branding/per-point freezing, computes endpoint shortening on demand, and trims step-label allocations.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: '全局 Theme/Token/Defaults/Classes 与复合默认通道落地，规范命名与公开面收敛',
            en: 'Global Theme/Token/Defaults/Classes, composite default channels, canonical naming, and export tightening',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：全局 Theme 结构、7 大抽象 Token 域与 $token 全链路解析（ADR-005 / ADR-006）',
                en: 'BREAKING: global Theme structure, 7 abstract Token domains, and $token resolution (ADR-005 / ADR-006)',
              },
              content: {
                zh: '升级 `IRScene.theme` 支持 `tokens` / `dark` 与 `ThemeDefinition` 返回 `ThemeOverrides`，导出 `CanonicalThemeTokens` 与闭合档位类型；按值原语接入 `$color.*` / `$palette.*` / `$spacing.*` / `$radius.*` / `$stroke.*` / `$font.*` / `$shadow.*` 并禁止普通颜色/字体以 `$` 开头。迁移：移除 `IRScope.theme`、`withTheme`、裸 `ShadowPreset`（改用 `$shadow.*`）与 `PresetDropShadowSchema`，上层改读 `context.theme.tokens`。',
                en: 'Upgrades `IRScene.theme` with `tokens`/`dark` and `ThemeOverrides`, exports `CanonicalThemeTokens` and closed scale types, and enables `$token` refs across value primitives with `$`-prefix guards. Migration: remove `IRScope.theme`, `withTheme`, bare `ShadowPreset` (use `$shadow.*`), and `PresetDropShadowSchema`; read `context.theme.tokens` instead of `colors`.',
              },
            },
            {
              label: {
                zh: 'BREAKING：全局 theme.defaults、Token 驱动内置风格、defaults.position 与 path.mark（ADR-007）',
                en: 'BREAKING: global theme.defaults, Token-driven built-in defaults, defaults.position, and path.mark (ADR-007)',
              },
              content: {
                zh: '抽象 `StyleDefaultsSchema` / `MergedStyleDefaults` 并接入 `theme.defaults`、`defaults.position`（含 `$spacing.*` 定位距离）与独立 `defaults.path.mark` 通道；内置默认风格改由抽象 Token 驱动（透明底 + `$color.foreground.primary` 描边 + `1px` 线宽 + `$radius.md` 圆角）；`Scope.defaults.reset` 仅重置 Scope 链路并回落 `theme.defaults`。',
                en: 'Introduces `StyleDefaultsSchema`/`MergedStyleDefaults` with `theme.defaults`, `defaults.position` (supporting `$spacing.*`), and dedicated `defaults.path.mark`; switches built-in defaults to Token-driven styling (transparent fill, `$color.foreground.primary` stroke, `1px` width, `$radius.md` radius); scopes `reset` to the Scope chain falling back to `theme.defaults`.',
              },
            },
            {
              label: {
                zh: 'BREAKING：全局 theme.classes、元素 class 与 namespace:type 复合默认通道（ADR-008）',
                en: 'BREAKING: global theme.classes, element class, and namespace:type composite defaults (ADR-008)',
              },
              content: {
                zh: '新增 `theme.classes`、元素 `class`（Core 保留实例字段）、`Scope.class` 按 `reset → class → defaults` 向下级联、`"namespace:type"` 复合默认通道（`CompositeDefinition.defaultsSchema`、`ScopeResetSchema`）及只读 `ScenePrimitiveBase.classes`；`CompositeContext` 新增 `classes` 与 `compositeDefaults`。',
                en: 'Adds `theme.classes`, element `class` (reserved Core instance field), `Scope.class` cascading (`reset → class → defaults`), `"namespace:type"` composite default channels (`CompositeDefinition.defaultsSchema`, `ScopeResetSchema`), readonly `ScenePrimitiveBase.classes`, and `CompositeContext.{classes,compositeDefaults}`.',
              },
            },
            {
              label: {
                zh: 'BREAKING：收敛公开导出面、统一规范命名并修复编译/级联缺陷',
                en: 'BREAKING: tighten public exports, unify canonical naming, and fix compile/cascade bugs',
              },
              content: {
                zh: '将主题令牌与路径标签参数类型统一命名为 `CanonicalThemeTokens` / `InputPathLabelPlacement`；收敛根导出面并修复主题级联、等宽字体估算、多图元节点类载体、路径解析与边界诊断隔离缺陷；补齐随包 `retikz-core` Skill 主题/明暗分流指南与示例。',
                en: 'Unifies naming to `CanonicalThemeTokens` and `InputPathLabelPlacement`, tightens root exports, fixes theme cascade, monospace estimation, multi-primitive node class carriers, path resolution, and boundary diagnostic isolation, and updates the bundled `retikz-core` Skill guide.',
              },
            },
          ],
        },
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
        zh: '贯通全局 theme.defaults/classes、元素 class 级联与复合默认上下文，接入 measureTextBlock，移除遗留编译距离/字号选项并修复增量失效边界。',
        en: 'Wires global theme.defaults/classes, element class cascading, composite default contexts, and measureTextBlock while removing legacy compile size/distance options and fixing incremental invalidation.',
      },
      highlights: [
        {
          label: {
            zh: 'BREAKING：贯通 Theme/Classes 级联与复合默认上下文并移除遗留编译选项',
            en: 'BREAKING: wire Theme/Classes cascading and composite defaults; remove legacy compile options',
          },
          content: {
            zh: '贯通 `theme.defaults`、`theme.classes`、元素 `class` 与 `Composite` 复合默认上下文（移除 `withTheme`）；移除 `CompileOptions.{fontSize,labelDistance,nodeDistance}`（改由主题 Token 与 `defaults` 驱动），并将增量更新策略命名统一为 `ReconcilerUpdatePolicy` / `updatePolicy`。',
            en: 'Wires `theme.defaults`, `theme.classes`, element `class`, and composite default contexts (removing `withTheme`); removes `CompileOptions.{fontSize,labelDistance,nodeDistance}` in favor of theme tokens and `defaults`; renames `ReconcilerUpdateStrategy`/`updateStrategy` to `ReconcilerUpdatePolicy`/`updatePolicy`.',
          },
        },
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
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: 'BREAKING：移除 CompileOptions.paths 自定义路径注册并适配扁平 Path 编译管线',
            en: 'BREAKING: remove CompileOptions.paths custom path registry and align with flattened Path compilation',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：移除 CompileOptions.paths 与路径注册表接线',
                en: 'BREAKING: remove CompileOptions.paths and custom path registry wiring',
              },
              content: {
                zh: '同步 Core 移除自定义 Path 扩展机制，删除 `CompileOptions.paths` 并精简无步骤标签路径在 Reconciler 中的槽位分配。',
                en: 'Drops `CompileOptions.paths` following Core custom-path removal and trims empty step-label slot allocations in Reconciler.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: '贯通 Theme/Classes 级联与复合默认上下文，移除遗留编译选项并统一 updatePolicy 命名',
            en: 'Wire Theme/Classes cascading and composite defaults, remove legacy compile options, and rename to updatePolicy',
          },
          items: [
            {
              label: {
                zh: '贯通类样式级联、Composite 复合默认上下文并修复增量缓存与致命路径归属',
                en: 'Wire class cascading and composite defaults; fix cache invalidation and fatal probe paths',
              },
              content: {
                zh: '贯通 `theme.defaults`、`theme.classes`、元素 `class` 级联与 `CompositeContext.{classes,compositeDefaults}`；修复 Path 类变更缓存失效、复合试算致命错误归属及增量诊断隔离问题。',
                en: 'Wires `theme.defaults`, `theme.classes`, element `class` cascading, and `CompositeContext.{classes,compositeDefaults}`; fixes Path class cache invalidation, composite fatal probe attribution, and incremental diagnostic isolation.',
              },
            },
            {
              label: {
                zh: 'BREAKING：移除 CompileOptions.{fontSize,labelDistance,nodeDistance} 并统一 ReconcilerUpdatePolicy 命名',
                en: 'BREAKING: remove CompileOptions.{fontSize,labelDistance,nodeDistance} and rename to ReconcilerUpdatePolicy',
              },
              content: {
                zh: '移除 `CompileOptions.{fontSize,labelDistance,nodeDistance}` 与 `withTheme`（迁移至 `theme.tokens.font.size`、`defaults.node.label.distance` 与 `defaults.position.distance`）；将 `ReconcilerUpdateStrategy` / `updateStrategy` 重命名为 `ReconcilerUpdatePolicy` / `updatePolicy`。',
                en: 'Removes `CompileOptions.{fontSize,labelDistance,nodeDistance}` and `withTheme` (migrate to `theme.tokens.font.size`, `defaults.node.label.distance`, and `defaults.position.distance`); renames `ReconcilerUpdateStrategy`/`updateStrategy` to `ReconcilerUpdatePolicy`/`updatePolicy`.',
              },
            },
          ],
        },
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
        zh: '重构 SVG 与 Canvas emit/runtime 分层架构，引入 SvgOutputMode 静态导出与 Canvas 单帧状态追踪热路径优化，并补齐离屏合成与主题监听。',
        en: 'Restructures SVG/Canvas emit/runtime layers, introduces SvgOutputMode static export and Canvas per-frame state tracking optimizations, and adds offscreen compositing and theme observation.',
      },
      highlights: [
        {
          label: {
            zh: 'Canvas 单帧状态追踪热路径优化与离屏半透明合成（ADR-004）',
            en: 'Canvas per-frame state tracking optimizations and offscreen alpha compositing (ADR-004)',
          },
          content: {
            zh: '引入 Canvas 2D 单帧状态镜像、按需 `save`/`restore`、纯直角矩形快路径与 Node 模块缓存，并优化 SVG 静态序列化及 Canvas 热路径；补齐跨 ShadowRoot 祖先主题监听、同时含填充与描边的半透明图元离屏合成及 SVG 锥形渐变动态色标告警；确保 `ScenePrimitiveBase.classes` 与 SVG DOM `class` 隔离。',
            en: 'Adds Canvas 2D per-frame state tracking, scoped `save`/`restore`, direct rect fast-paths, and Node module caching alongside SVG serialization and Canvas hot-path optimizations; adds cross-ShadowRoot ancestor theme observation, offscreen compositing for translucent filled+stroked primitives, SVG conic gradient dynamic-stop warnings, and SVG DOM isolation for `ScenePrimitiveBase.classes`.',
          },
        },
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
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: '随 Kernel 0.6.0-alpha.3 同步版本',
            en: 'Lockstep version bump with Kernel 0.6.0-alpha.3',
          },
          items: [
            {
              label: {
                zh: '随 Kernel 组同步发布',
                en: 'Lockstep release with Kernel group',
              },
              content: {
                zh: '随 Kernel `0.6.0-alpha.3` 同步版本，无公开 API 变更。',
                en: 'Lockstep version bump with Kernel `0.6.0-alpha.3` with no public API changes.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: 'Canvas 单帧状态追踪优化、离屏半透明合成、祖先主题监听与 defaultFontFamily 移除',
            en: 'Canvas per-frame state tracking, offscreen translucent compositing, ancestor theme observation, and defaultFontFamily removal',
          },
          items: [
            {
              label: {
                zh: 'Canvas 2D 单帧状态追踪、按需隔离、Node 模块缓存与热路径优化（ADR-004）',
                en: 'Canvas 2D per-frame state tracking, scoped isolation, Node module caching, and hot-path optimizations (ADR-004)',
              },
              content: {
                zh: '落地 Canvas 单帧状态去重、按需 `save`/`restore`、直角矩形 `fillRect`/`strokeRect` 快路径与 `@retikz/render/canvas-node` 模块缓存；减少 SVG 静态构建中间对象与正则开销并跳过 Canvas 恒等透明度作用域。',
                en: 'Implements Canvas per-frame state deduplication, scoped `save`/`restore`, direct `fillRect`/`strokeRect` fast-paths, and `@retikz/render/canvas-node` module caching; cuts SVG static build allocations and skips Canvas identity opacity scopes.',
              },
            },
            {
              label: {
                zh: '补齐 Canvas 祖先主题监听、半透明离屏合成、SVG 锥形渐变告警与类 DOM 隔离',
                en: 'Add Canvas ancestor theme observation, translucent offscreen compositing, SVG conic warnings, and class DOM isolation',
              },
              content: {
                zh: '扩展 Canvas 主题观察至跨 ShadowRoot 祖先链与文档根，为同时含可见填充与描边的半透明图元提供按需离屏合成，为 SVG 动态色标锥形渐变发射 `onWarn` 告警；确保 `ScenePrimitiveBase.classes` 不泄漏至 SVG DOM `class`；修复 Canvas 渐变降级与 SVG 透明阴影边界缺陷。',
                en: 'Extends Canvas theme observation across ShadowRoot ancestors and document root, adds on-demand offscreen compositing for translucent filled+stroked primitives, emits `onWarn` for dynamic-stop SVG conic gradients, isolates `ScenePrimitiveBase.classes` from SVG DOM `class`, and fixes Canvas gradient fallback and SVG transparent shadow edge cases.',
              },
            },
            {
              label: {
                zh: 'BREAKING：移除 defaultFontFamily 选项并统一水合配置命名',
                en: 'BREAKING: remove defaultFontFamily option and unify hydration config naming',
              },
              content: {
                zh: '移除 SVG 与 Canvas 的 `defaultFontFamily` 配置选项（改由 Theme 字体 Token 与静态 SVG 自动主字体提升承担），并同步收敛水合配置命名。',
                en: 'Removes `defaultFontFamily` from SVG and Canvas options (superseded by theme font tokens and static SVG dominant-font hoisting) and unifies hydration config naming.',
              },
            },
          ],
        },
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
        zh: '支持新版全局 Theme 与元素 class，renderToSvg 透传 output.mode，移除隐式字体回退并修复运行时发布与挂载边界。',
        en: 'Supports the new global Theme and element class, forwards output.mode in renderToSvg, removes implicit font fallback, and fixes runtime publish and mount edge cases.',
      },
      highlights: [
        {
          label: {
            zh: '接入全局 Theme/Classes 并修复 onPublish 异常状态分叉',
            en: 'Adopt global Theme/Classes and fix onPublish exception state divergence',
          },
          content: {
            zh: '透传新版 `IRScene.theme`（`tokens`/`dark`/`defaults`/`classes`）与元素 `class`，移除 `IRScope.theme` 与文本测量对 `document.body` 计算字体的隐式回退，并修复 `onPublish` 抛错后的运行时版本分叉。',
            en: 'Forwards the new `IRScene.theme` (`tokens`/`dark`/`defaults`/`classes`) and element `class`, removes `IRScope.theme` and implicit `document.body` computed font fallback, and fixes runtime version divergence after `onPublish` throws.',
          },
        },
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
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: 'BREAKING：移除自定义 Path 扩展输入与 paths 编译选项透传',
            en: 'BREAKING: remove custom Path extension input and paths compile option forwarding',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：收窄 InputPath 并移除 paths 扩展透传',
                en: 'BREAKING: narrow InputPath and remove paths extension forwarding',
              },
              content: {
                zh: '同步 Core 移除 `kind` / `kindOptions` 与 `paths` 注册选项，`path()` 与 `InputPath` 回归单一强类型路径契约。',
                en: 'Removes `kind`/`kindOptions` and `paths` registration forwarding; `path()` and `InputPath` now follow the single strongly typed Path contract.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: '支持新版全局 Theme/class，移除隐式字体回退并修复 onPublish 异常分叉',
            en: 'Support global Theme/class, remove implicit font fallback, and fix onPublish divergence',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：透传新版 IRTheme/class，移除 Scope theme 与 document.body 隐式字体回退',
                en: 'BREAKING: forward new IRTheme/class; remove Scope theme and document.body font fallback',
              },
              content: {
                zh: '透传新版 `IRScene.theme` 与元素 `class`，同步移除 `Scope` 上的 `theme` 字段、遗留字号/间距编译选项及文本测量对 `document.body` 的隐式字体回退；统一 `updatePolicy` 命名。',
                en: 'Forwards the new `IRScene.theme` and element `class`, removes `theme` on `Scope`, legacy size/distance compile options, and implicit `document.body` font fallback in text measurement, and adopts `updatePolicy` naming.',
              },
            },
            {
              label: {
                zh: '修复 onPublish 异常后的运行时版本分叉',
                en: 'Fix runtime version divergence after onPublish throws',
              },
              content: {
                zh: '确保 `onPublish` 回调抛出异常时运行时内部版本与提交状态保持一致。',
                en: 'Keeps runtime version and commit state consistent when an `onPublish` callback throws.',
              },
            },
          ],
        },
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
        zh: '接入全局 Theme/Defaults 与图元 className，移除 Layout.rootScope 与 Scope.theme，并补齐 StepLabel.keepUpright 与挂载诊断修复。',
        en: 'Adopts global Theme/Defaults and element className, removes Layout.rootScope and Scope.theme, and adds StepLabel.keepUpright alongside mount/diagnostic fixes.',
      },
      highlights: [
        {
          label: {
            zh: 'BREAKING：图元 className 映射、新版 Theme 透传与移除 Layout.rootScope / Scope.theme',
            en: 'BREAKING: element className mapping, new Theme pass-through, and removal of Layout.rootScope / Scope.theme',
          },
          content: {
            zh: '`<Node>` / `<Path>` / `<Draw>` / `<Scope>` 新增 `className?: IRClassValue` 映射至 IR `class`（与 `<Layout className>` 隔离）；`<Layout theme>` 与 `<ThemeProvider theme>` 透传新版 `IRTheme`；移除 `<Layout rootScope>` 与 `<Scope theme>`，并将增量策略属性统一为 `updatePolicy`。',
            en: 'Adds `className?: IRClassValue` on `<Node>`/`<Path>`/`<Draw>`/`<Scope>` mapping to IR `class` (isolated from `<Layout className>`), forwards the new `IRTheme` on `<Layout>` and `<ThemeProvider>`, removes `<Layout rootScope>` and `<Scope theme>`, and renames `updateStrategy` to `updatePolicy`.',
          },
        },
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
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: 'BREAKING：移除 Layout.extensions.paths 与 Path/Draw 的 kind/kindOptions 属性',
            en: 'BREAKING: remove Layout.extensions.paths and kind/kindOptions props on Path/Draw',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：移除自定义 Path 扩展属性与宿主透传',
                en: 'BREAKING: remove custom Path extension props and host forwarding',
              },
              content: {
                zh: '移除 `<Layout extensions={{ paths }}>` 与 `<Path>`/`<Draw>` 的 `kind`/`kindOptions` 属性；流带请迁移至 `@retikz/standard-react/ribbon` 的 `<Ribbon>` 组件。',
                en: 'Removes `<Layout extensions={{ paths }}>` and `kind`/`kindOptions` on `<Path>`/`<Draw>`. Migrate ribbons to `<Ribbon>` from `@retikz/standard-react/ribbon`.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: '图元 className 映射、移除 Layout.rootScope/Scope.theme 并修复主题崩溃与首帧诊断',
            en: 'Element className mapping, removal of Layout.rootScope/Scope.theme, and theme/diagnostic fixes',
          },
          items: [
            {
              label: {
                zh: '图元组件新增 className 并接入新版全局 IRTheme（ADR-005 ~ ADR-008）',
                en: 'Add element className and adopt new global IRTheme (ADR-005 ~ ADR-008)',
              },
              content: {
                zh: '`<Node>` / `<Path>` / `<Draw>` / `<Scope>` 支持 `className?: IRClassValue` 并映射至 IR `class`；`<Layout>` 与 `<ThemeProvider>` 使用 `mergeThemes` 递归合并 `tokens`/`dark`/`defaults`/`classes`。',
                en: 'Adds `className?: IRClassValue` mapping to IR `class` on `<Node>`/`<Path>`/`<Draw>`/`<Scope>`; merges nested `tokens`/`dark`/`defaults`/`classes` via `mergeThemes` on `<Layout>` and `<ThemeProvider>`.',
              },
            },
            {
              label: {
                zh: 'BREAKING：移除 Layout.rootScope、Scope.theme 并统一 updatePolicy 命名',
                en: 'BREAKING: remove Layout.rootScope and Scope.theme; rename to updatePolicy',
              },
              content: {
                zh: '移除 `<Layout rootScope>`（迁移至 `theme.defaults`）与 `<Scope theme>`，不再隐式插入根 `<Scope>`；同步将 `updateStrategy` 属性重命名为 `updatePolicy`。',
                en: 'Removes `<Layout rootScope>` (migrate to `theme.defaults`) and `<Scope theme>` without inserting an implicit root `<Scope>`, and renames `updateStrategy` to `updatePolicy`.',
              },
            },
            {
              label: {
                zh: '修复已挂载非法主题崩溃、首帧诊断漏报与嵌入异常包装',
                en: 'Fix mounted invalid-theme crash, missing initial diagnostics, and embed error wrapping',
              },
              content: {
                zh: '修复组件已挂载后切换非法主题导致的崩溃、首帧编译诊断漏报及嵌入子组件异常包装边界问题。',
                en: 'Fixes crashes when switching to an invalid theme after mount, missed initial-frame diagnostics, and embedded child exception wrapping.',
              },
            },
          ],
        },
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
          version: 'alpha.3',
          date: '2027-01-01',
          summary: {
            zh: '随 Kernel 0.6.0-alpha.3 同步版本',
            en: 'Lockstep version bump with Kernel 0.6.0-alpha.3',
          },
          items: [
            {
              label: {
                zh: '随 Kernel 组同步发布',
                en: 'Lockstep release with Kernel group',
              },
              content: {
                zh: '随 Kernel `0.6.0-alpha.3` 同步版本，无公开 API 变更。',
                en: 'Lockstep version bump with Kernel `0.6.0-alpha.3` with no public API changes.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-12-31',
          summary: {
            zh: '随 Kernel 0.6.0-alpha.2 同步版本并完成内部模块结构拆分',
            en: 'Lockstep bump with Kernel 0.6.0-alpha.2 and internal module restructuring',
          },
          items: [
            {
              label: {
                zh: '随 Kernel 组同步发布并重构内部 SVG lowering 模块分层',
                en: 'Lockstep release with Kernel group and internal SVG lowering layering cleanup',
              },
              content: {
                zh: '随 Kernel `0.6.0-alpha.2` 同步版本，拆分超长 MathJax SVG 解析与下沉模块并保持公开 API 与行为兼容。',
                en: 'Lockstep version bump with Kernel `0.6.0-alpha.2`, restructuring internal MathJax SVG parsing and lowering modules with no public API changes.',
              },
            },
          ],
        },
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
