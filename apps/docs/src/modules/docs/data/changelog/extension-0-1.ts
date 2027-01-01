import type { Release } from '../types';

/** Extension 首个 alpha 版本的变更 */
export const extensionV01: Release = {
  minor: 'v0.1',
  stableDate: null,
  packages: [
    {
      pkg: '@retikz/extension',
      version: 'v0.1',
      description: {
        zh: '官方节点形状、箭头、连接面、沿线标记、平铺图案、裁剪定义与动画效果预设，统一从包根按需导入。',
        en: 'Optional node shapes, arrows, boundaries, path marks, tile patterns, clips, and animation effect presets, all imported from the package root.',
      },
      highlights: [
        {
          label: {
            zh: 'BREAKING：移除旧版 Path Ribbon 实现（迁移至 @retikz/standard/ribbon）',
            en: 'BREAKING: remove legacy Path Ribbon implementation (migrated to @retikz/standard/ribbon)',
          },
          content: {
            zh: '随 Kernel 0.6 移除自定义 Path 扩展机制，彻底删除 `@retikz/extension` 中的旧版 `ribbon` 路径定义、宽度 profile 与端帽注册体系。迁移方式：流带能力改由独立复合图元 `@retikz/standard/ribbon`（及双宿主入口 `@retikz/standard-vanilla/ribbon`、`@retikz/standard-react/ribbon`）提供。',
            en: 'Following Kernel 0.6 removal of custom Path extensions, removes the legacy `ribbon` path definition, width profile, and cap registry from `@retikz/extension`. Migration: use the standalone `@retikz/standard/ribbon` composite (with `@retikz/standard-vanilla/ribbon` and `@retikz/standard-react/ribbon`).',
          },
        },
        {
          label: { zh: '补齐 Boundary、Mark 与 Pattern 扩展', en: 'Add Boundary, Mark, and Pattern extensions' },
          content: {
            zh: '新增 9 种连接面（`cardinal`、`horizontalPorts`、`verticalPorts`、`compass`、`capsule`、`roundedRect`、`sidePorts`、`paddedRect`、`center`）、14 种沿线标记与 9 种无缝平铺图案，统一从包根按需导入并与既有扩展零名称冲突。',
            en: 'Adds 9 connection boundaries (`cardinal`, `horizontalPorts`, `verticalPorts`, `compass`, `capsule`, `roundedRect`, `sidePorts`, `paddedRect`, `center`), 14 path marks, and 9 seamless tile patterns, all exported from the root with zero name collisions.',
          },
        },
        {
          label: {
            zh: 'BREAKING：流带标签迁入 kindOptions.label',
            en: 'BREAKING: Ribbon centerline labels under kindOptions.label',
          },
          content: {
            zh: 'Ribbon 中心线标签改由 kindOptions.label 持有，支持单个对象或非空数组并独立设置 placement（inside / outside），顶层 Path.label 不再接受；同时支持与 start.label / end.label 共存。',
            en: 'Ribbon centerline labels now live under kindOptions.label, accepting a single label or non-empty array with independent inside / outside placement. Top-level Path.label is no longer accepted, while start.label / end.label coexist cleanly.',
          },
        },
        {
          label: {
            zh: 'BREAKING：内置名称、错误码与极坐标类型统一',
            en: 'BREAKING: Builtin names, error codes, and polar type alignment',
          },
          content: {
            zh: '内置名称常量统一为 BuiltinXxx 命名（BuiltinExtensionShapeName、BuiltinExtensionArrowName、BuiltinRibbonCap、BuiltinRibbonWidthProfile）；RetikzExtensionErrorCode 按包边界收敛；Ribbon 方向类型同步使用 IRPolarPosition，路径裁剪命令采用公开导出的 PathClipCommandSchema。',
            en: 'Built-in name constants align on BuiltinXxx naming (BuiltinExtensionShapeName, BuiltinExtensionArrowName, BuiltinRibbonCap, BuiltinRibbonWidthProfile). RetikzExtensionErrorCode aligns with package boundaries, Ribbon directions use IRPolarPosition, and path clips validate against exported PathClipCommandSchema.',
          },
        },
        {
          label: { zh: '流带端帽校验与几何采样修复', en: 'Ribbon cap validation and sampling fixes' },
          content: {
            zh: '修正流带端点宽度与方向校验并简化几何采样；按旋转后的弧端点和包络校验圆弧与自定义端帽，避免旋转或非零偏移场景下的误判。',
            en: 'Fixes Ribbon endpoint width and direction validation while simplifying geometric sampling, and validates arc and custom caps against rotated arc endpoints and envelopes.',
          },
        },
        {
          label: { zh: '流带端点标签', en: 'Ribbon endpoint labels' },
          content: {
            zh: 'start.label / end.label 直接复用 Kernel BoundaryLabelSchema，支持多行、富文本、字体与颜色继承，以及 none / radial / tangent / 数值旋转。位置由最终端帽曲线的外向支撑线决定，内置与自定义端帽使用同一规则；可与中心线 kindOptions.label 共存，并统一响应 Path.rotate / scale。',
            en: 'start.label / end.label directly reuse Kernel BoundaryLabelSchema, with multiline and rich text, inherited fonts and colors, and none / radial / tangent / numeric rotation. Position derives from the final cap curve support line, using the same rule for builtin and custom caps. Endpoint labels coexist with the centerline kindOptions.label; all ribbon geometry and labels respond to Path.rotate / scale together.',
          },
        },
        {
          label: { zh: '流带端面与端帽', en: 'Ribbon sections and caps' },
          content: {
            zh: 'start.direction / end.direction 独立控制端面轴线，支持角度、非零向量和极坐标，默认 auto 取中心线法线；不改变中心线走向。中心线标签仍沿中心线切线，端帽及端帽标签跟随最终端面。侧边默认采用弧长采样与 Math 过点曲线，端帽独立连接。自定义端帽与内置端帽共用 Definition；arc 使用局部圆心与弦宽。宽度改用 kind 区分的 fixed/taper/stops/profile 对象，各分支有独立 Schema；移除数值 width、start.width/end.width 和顶层 interpolation。迁移时将 samples 改为 sampling，将字符串 cap 改为 { name, params }，provider 数组参数改为 { profiles, caps }，并重新核对旧 direction 和 arc 圆心。boundary 保留原曲线且不接受采样或端帽配置。',
            en: 'start.direction / end.direction independently control the section axes with angles, nonzero vectors, or polar coordinates; auto defaults to the centerline normal without rerouting the centerline. Centerline labels retain the centerline tangent; caps and cap labels follow the final sections. Sides use arc-length sampling and Math through-point curves, with independent cap joins. Custom and builtin caps share a Definition; arc uses a local center and chord width. Widths now use fixed/taper/stops/profile objects discriminated by kind, each with an independent schema. Numeric width, start.width/end.width, and top-level interpolation are removed. Replace samples with sampling, string caps with { name, params }, and provider array arguments with { profiles, caps }; reinterpret existing direction and arc centers. Boundary mode preserves authored curves and rejects sampling or cap options.',
          },
        },
        {
          label: { zh: '独立官方扩展包', en: 'Independent official extension package' },
          content: {
            zh: '原 Standard 扩展子入口迁至 @retikz/extension 根入口。集合与名称常量采用 Extension 前缀，扩展错误使用 RetikzExtensionError；绘图输入、注册 key 与渲染行为保持不变。所有包和文档消费者同步迁移，不保留旧入口或别名。',
            en: 'Standard provider subpaths move to the @retikz/extension root. Collections and name constants use the Extension prefix; extension errors use RetikzExtensionError. Drawing inputs, registration keys, and rendering behavior are unchanged. Package and docs consumers migrate together, with no old entry points or aliases.',
          },
        },
        {
          label: { zh: '动画效果预设', en: 'Animation effect presets' },
          content: {
            zh: 'grow、growUp、pulse、spin、flash、blink、wiggle 及专属选项统一从 Extension 根入口导入，替代原 Core 效果预设入口。Core 保留基础预设与通用轨道工具；效果默认值、已保存轨道 JSON 和播放机制不变。',
            en: 'Import grow, growUp, pulse, spin, flash, blink, wiggle and their options from the Extension root instead of their former Core entry. Core retains basic presets and track utilities; defaults, saved track JSON, and playback are unchanged.',
          },
        },
      ],
      subVersions: [
        {
          version: 'rc.1',
          date: '2027-01-01',
          summary: {
            zh: '进入 RC（冻结公开 API）：移除旧版 Path Ribbon 实现并适配 Kernel 0.6.0-alpha.3 主题与路径契约',
            en: 'Enter RC (frozen public API): remove legacy Path Ribbon implementation and align with Kernel 0.6.0-alpha.3 theme/path contracts',
          },
          items: [
            {
              label: {
                zh: 'BREAKING：移除旧版 ribbon 实现与相关导出',
                en: 'BREAKING: remove legacy ribbon implementation and exports',
              },
              content: {
                zh: '随 Kernel 0.6 移除自定义 Path 扩展，删除 `@retikz/extension` 中的旧版 `ribbon` 路径定义、profile/cap 注册表与枚举；流带请迁移至 `@retikz/standard/ribbon`。',
                en: 'Removes the legacy `ribbon` path definition, profile/cap registries, and enums from `@retikz/extension` following Kernel 0.6 custom-path removal; migrate to `@retikz/standard/ribbon`.',
              },
            },
            {
              label: {
                zh: '适配 Kernel 0.6 全局主题 Token / 正交样式级联并完成 RC 公开面与 JSDoc 核验',
                en: 'Align with Kernel 0.6 global Theme/Tokens/cascade and pass RC public-API & JSDoc audits',
              },
              content: {
                zh: '同步适配 Kernel `0.6.0-alpha.3` 全局主题 Token 与样式边界，完成首次 RC 公开导出收敛与 JSDoc 边界核验，冻结 0.1 公开面。',
                en: 'Aligns with Kernel `0.6.0-alpha.3` theme tokens and style boundaries, passes the first-RC public API convergence and JSDoc audits, and freezes the 0.1 public surface.',
              },
            },
          ],
        },
        {
          version: 'beta.2',
          date: '2026-12-27',
          summary: {
            zh: '适配 Kernel 0.6.0-alpha.1 强类型参数与 Schema 硬化，随包提供绘图 Skill 并对齐端帽去重',
            en: 'Align with Kernel 0.6.0-alpha.1 typed params and hardened schemas, bundle drawing Skill, and fix cap deduplication',
          },
          items: [
            {
              label: {
                zh: '适配 Kernel 0.6 强类型 paramsSchema 与节点形状/流带 Schema 收紧',
                en: 'Align with Kernel 0.6 typed paramsSchema and tighten node-shape/ribbon schemas',
              },
              content: {
                zh: '同步接入 Core `PatternDefinition`/`MarkDefinition` 强类型 `paramsSchema`、`tile.background` 单一底色真源与节点圆角 `shape.params` 收敛；收紧节点形状与流带 Schema 契约，补齐 Ribbon 端帽参数归类并修复同引用幂等去重语义。',
                en: 'Adopts Core typed `PatternDefinition`/`MarkDefinition` `paramsSchema`, single-source `tile.background`, and `shape.params` corner radius; tightens node-shape and ribbon schemas, classifies Ribbon cap parameters, and fixes same-reference idempotent deduplication.',
              },
            },
            {
              label: {
                zh: '随包提供绘图 Skill、完善 Schema 描述与 npm README',
                en: 'Bundle drawing Skill and improve Schema descriptions and npm README',
              },
              content: {
                zh: '随包分发面向 CLI 与 AI 工具的 `retikz-extension` 绘图 Skill、主题参考文档与可运行示例，并同步精炼 Schema 中文说明与 npm README。',
                en: 'Bundles the `retikz-extension` Skill, topical references, and runnable examples for CLI and AI tooling alongside refined schema descriptions and npm README.',
              },
            },
          ],
        },
        {
          version: 'beta.1',
          date: '2026-12-20',
          summary: {
            zh: '进入 Beta：新增 Boundary/Mark/Pattern 32 项扩展、Ribbon layout/emit 分离与导出面收敛，适配 Kernel 0.5.0',
            en: 'Enter Beta: add 32 Boundary/Mark/Pattern extensions, split Ribbon layout/emit, tighten exports, and align with Kernel 0.5.0',
          },
          items: [
            {
              label: {
                zh: '新增 9 种 Boundary、14 种 Mark 与 9 种 Pattern 官方扩展',
                en: 'Add 9 Boundary, 14 Mark, and 9 Pattern official extensions',
              },
              content: {
                zh: '导出 `BuiltinExtensionBoundaryName` / `extensionBoundaryDefinitions`、`BuiltinExtensionMarkName` / `extensionMarkDefinitions`、`BuiltinExtensionPatternName` / `extensionPatternDefinitions` 及单项 Definition、Provider 与严格参数 Schema。',
                en: 'Exports `BuiltinExtensionBoundaryName` / `extensionBoundaryDefinitions`, `BuiltinExtensionMarkName` / `extensionMarkDefinitions`, `BuiltinExtensionPatternName` / `extensionPatternDefinitions`, plus per-item definitions, providers, and strict parameter schemas.',
              },
            },
            {
              label: {
                zh: 'BREAKING：Ribbon 分离 layout/emit、标签迁入 kindOptions.label 并收敛内部导出',
                en: 'BREAKING: split Ribbon layout/emit, move labels to kindOptions.label, and trim exports',
              },
              content: {
                zh: 'Ribbon 路径定义适配 Core `layout`/`emit` 两阶段分离；中心线标签改由 `kindOptions.label` 持有（拒绝顶层 `Path.label`）；收敛 Ribbon 内部导出与死代码。',
                en: 'Adapts Ribbon path definition to Core `layout`/`emit` stages, moves centerline labels to `kindOptions.label` (rejecting top-level `Path.label`), and trims internal Ribbon exports and dead code.',
              },
            },
            {
              label: {
                zh: 'BREAKING：内置名称、错误码与极坐标类型统一，并修复端帽与采样校验',
                en: 'BREAKING: align Builtin names, error codes, and IRPolarPosition; fix cap and sampling checks',
              },
              content: {
                zh: '内置名称常量统一为 `BuiltinExtensionShapeName`、`BuiltinExtensionArrowName`、`BuiltinRibbonCap` 与 `BuiltinRibbonWidthProfile`；统一 `RetikzExtensionErrorCode` 与 `IRPolarPosition`；导出 `PathClipCommandSchema` 并修复旋转/偏移场景下的端帽校验与几何采样。',
                en: 'Aligns built-in constants (`BuiltinExtensionShapeName`, `BuiltinExtensionArrowName`, `BuiltinRibbonCap`, `BuiltinRibbonWidthProfile`), `RetikzExtensionErrorCode`, and `IRPolarPosition`; exports `PathClipCommandSchema` and fixes rotated/offset cap validation and geometric sampling.',
              },
            },
          ],
        },
        {
          version: 'alpha.2',
          date: '2026-10-08',
          summary: {
            zh: '流带端点标签；流带端面与端帽',
            en: 'Ribbon endpoint labels; Ribbon sections and caps',
          },
          items: [
            {
              label: {
                zh: '流带端点标签',
                en: 'Ribbon endpoint labels',
              },
              content: {
                zh: 'start.label / end.label 直接复用 Kernel BoundaryLabelSchema，支持多行、富文本、字体与颜色继承，以及 none / radial / tangent / 数值旋转。位置由最终端帽曲线的外向支撑线决定，内置与自定义端帽使用同一规则；可与中心线 kindOptions.label 共存，并统一响应 Path.rotate / scale。',
                en: 'start.label / end.label directly reuse Kernel BoundaryLabelSchema, with multiline and rich text, inherited fonts and colors, and none / radial / tangent / numeric rotation. Position derives from the final cap curve support line, using the same rule for builtin and custom caps. Endpoint labels coexist with the centerline kindOptions.label; all ribbon geometry and labels respond to Path.rotate / scale together.',
              },
            },
            {
              label: {
                zh: '流带端面与端帽',
                en: 'Ribbon sections and caps',
              },
              content: {
                zh: 'start.direction / end.direction 独立控制端面轴线，支持角度、非零向量和极坐标，默认 auto 取中心线法线；不改变中心线走向。中心线标签仍沿中心线切线，端帽及端帽标签跟随最终端面。侧边默认采用弧长采样与 Math 过点曲线，端帽独立连接。自定义端帽与内置端帽共用 Definition；arc 使用局部圆心与弦宽。宽度改用 kind 区分的 fixed/taper/stops/profile 对象，各分支有独立 Schema；移除数值 width、start.width/end.width 和顶层 interpolation。迁移时将 samples 改为 sampling，将字符串 cap 改为 { name, params }，provider 数组参数改为 { profiles, caps }，并重新核对旧 direction 和 arc 圆心。boundary 保留原曲线且不接受采样或端帽配置。',
                en: 'start.direction / end.direction independently control the section axes with angles, nonzero vectors, or polar coordinates; auto defaults to the centerline normal without rerouting the centerline. Centerline labels retain the centerline tangent; caps and cap labels follow the final sections. Sides use arc-length sampling and Math through-point curves, with independent cap joins. Custom and builtin caps share a Definition; arc uses a local center and chord width. Widths now use fixed/taper/stops/profile objects discriminated by kind, each with an independent schema. Numeric width, start.width/end.width, and top-level interpolation are removed. Replace samples with sampling, string caps with { name, params }, and provider array arguments with { profiles, caps }; reinterpret existing direction and arc centers. Boundary mode preserves authored curves and rejects sampling or cap options.',
              },
            },
          ],
        },
        {
          version: 'alpha.1',
          date: '2026-09-22',
          summary: {
            zh: '首次提供独立的官方节点形状、箭头、裁剪、Ribbon 与动画效果预设；依赖 Kernel 0.5.0-alpha.5，统一根入口，不自动注册，无独立 React / Vanilla 适配包。',
            en: 'Introduces independent official node shapes, arrows, clips, Ribbon, and animation effect presets. Depends on Kernel 0.5.0-alpha.5, with one root entry, no automatic registration, and no separate React or Vanilla adapters.',
          },
          items: [],
        },
      ],
    },
  ],
};
