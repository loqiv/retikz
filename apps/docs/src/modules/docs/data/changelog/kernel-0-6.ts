import type { Release } from '../types';

/** Kernel v0.6 开发中里程碑 */
export const kernelV06: Release = {
  minor: 'v0.6',
  stableDate: null,
  packages: [
    {
      pkg: '@retikz/render',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: 'Kernel v0.6 重构 Render SVG 输出模式，以 SvgOutputMode 区分水合与离线静态导出并大幅缩减独立 SVG 体积。',
        en: 'Kernel v0.6 introduces SvgOutputMode to separate hydratable SVG output from standalone static exports with deterministic size optimizations.',
      },
      highlights: [
        {
          label: {
            zh: '待发布：BREAKING 以 SvgOutputMode 取代 reusePaths',
            en: 'Unreleased: BREAKING replace reusePaths with SvgOutputMode',
          },
          content: {
            zh: "`@retikz/render/svg` 新增 `SvgOutputMode`（`Hydratable: 'hydratable'`、`Static: 'static'`）与 `SvgDocumentOptions.mode`（默认 `'hydratable'`），直接移除 `RenderToStringOptions.reusePaths`。迁移方式：离线独立导出将 `renderToSvgString(scene, { idPrefix, reusePaths: true })` 改为 `renderToSvgString(scene, { idPrefix, mode: SvgOutputMode.Static })`；需要客户端水合或保留式增量对账的调用方保持默认 `'hydratable'`。`SvgStructuralAttrs` 同步新增可选 `xmlns`。",
            en: "`@retikz/render/svg` exports `SvgOutputMode` (`Hydratable: 'hydratable'`, `Static: 'static'`) and adds `SvgDocumentOptions.mode` (default `'hydratable'`), removing `RenderToStringOptions.reusePaths`. Migration: for standalone offline exports, replace `renderToSvgString(scene, { idPrefix, reusePaths: true })` with `renderToSvgString(scene, { idPrefix, mode: SvgOutputMode.Static })`; callers needing client hydration or retained incremental reconciliation keep the default `'hydratable'`. `SvgStructuralAttrs` also adds optional `xmlns`.",
          },
        },
        {
          label: {
            zh: '待发布：全模式精简与静态独立 SVG 体积优化',
            en: 'Unreleased: Shared SVG trimming and static standalone optimizations',
          },
          content: {
            zh: '全模式省略非继承默认值、无描边附属 `stroke-*`、恒等变换与无冲突单行 `<tspan>`，并修复箭头坐标与防退化缩放精度；`static` 模式下 `renderToSvgString` 自动写入 `xmlns="http://www.w3.org/2000/svg"`（`buildSvgDocument` 不写入），并统一省略安全继承默认值（含 `clip-rule="nonzero"`）与无视觉描边、剥离水合与运行时交互挂点（实时模式交互轨道经 `onWarn` 降级告警）、拍平空 `<g>` 并合并单子纯变换 `<g>`、等价提升主 `font-family`，并在描述树层扩展 `<defs>`/`<use>` 路径复用至带描边路径与箭头。',
            en: 'Both modes now omit non-inherited defaults, dead `stroke-*` attributes, identity transforms, and conflict-free single-line `<tspan>` wrappers while rounding arrow transforms without collapsing small or near-1 scales. Under `static` mode, `renderToSvgString` automatically adds `xmlns="http://www.w3.org/2000/svg"` (omitted by `buildSvgDocument`), while omitting safe inherited defaults (including `clip-rule="nonzero"`) and visually invisible strokes, stripping hydration/WAAPI attributes (degrading live interactive tracks via `onWarn`), collapsing empty `<g>` wrappers and merging single-child transform-only `<g>` chains, hoisting dominant `font-family` safely, and expanding descriptor-level `<defs>`/`<use>` reuse to stroked paths and arrows.',
          },
        },
      ],
      subVersions: [],
    },
    {
      pkg: '@retikz/vanilla',
      stableDate: null,
      version: 'v0.6',
      description: {
        zh: 'renderToSvg 透传 output.mode，支持确定性离线静态 SVG 导出。',
        en: 'renderToSvg forwards output.mode for deterministic standalone static SVG exports.',
      },
      highlights: [
        {
          label: {
            zh: '待发布：renderToSvg 支持 output.mode',
            en: 'Unreleased: renderToSvg supports output.mode',
          },
          content: {
            zh: "`RenderToSvgOptions.output` 新增可选 `mode?: SvgOutputMode` 并透传至 `renderToSvgString`。`mode: 'static'` 下未传 `animation.enabled` 时跨环境默认启用自动播放（不跟随宿主 `prefers-reduced-motion`），显式 `enabled: false` 与 `snapshotAt` 仍按原优先级生效。",
            en: "`RenderToSvgOptions.output` adds optional `mode?: SvgOutputMode` forwarded to `renderToSvgString`. Under `mode: 'static'`, omitting `animation.enabled` deterministically defaults to autoplay independent of host `prefers-reduced-motion`, while explicit `enabled: false` and `snapshotAt` keep precedence.",
          },
        },
      ],
      subVersions: [],
    },
  ],
};
