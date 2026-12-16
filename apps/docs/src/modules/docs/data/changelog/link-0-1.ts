import type { Release, SubVersion } from '../types';

const linkMilestones: Array<SubVersion> = [
  {
    version: 'alpha.1',
    date: '2026-12-16',
    summary: {
      zh: '首次发布 Link package family（由原 `@retikz/diagram` 拆分并移除 `@retikz/graph` 依赖），独立承接 Flow 流程图、自动分层布局、多路由与直接 Core 下沉能力。',
      en: 'First Link package-family release (split from legacy `@retikz/diagram` with `@retikz/graph` removed), owning Flow diagrams, layered layout, multi-kind routing, and direct Core lowering.',
    },
    items: [
      {
        label: { zh: '待发布 · 拆包迁移与直接 Core 下沉', en: 'Unreleased · Package split and direct Core lowering' },
        content: {
          zh: 'BREAKING：原 `@retikz/diagram` 拆分为 `@retikz/link`（承接 `/flow`）与 `@retikz/lane`（承接 `/branch`），移除 `@retikz/graph`。Flow Source 改用 `namespace: "link"` 与 `nodes` / `edges` 目录，直接下沉至 Core `Node` / `Path` / `Scope` 与 Standard `Surface` / `Legend`，不再提供 `graphRules` 与 UML 角色/状态字段。',
          en: 'BREAKING: legacy `@retikz/diagram` splits into `@retikz/link` (`/flow`) and `@retikz/lane` (`/branch`), and `@retikz/graph` is removed. Flow Source uses `namespace: "link"` with `nodes` and `edges` catalogs, lowering directly to Core `Node`/`Path`/`Scope` and Standard `Surface`/`Legend`, without `graphRules` or UML role/status fields.',
        },
      },
      {
        label: {
          zh: '待发布 · 分组等高与同级容器等宽',
          en: 'Unreleased · Equal-height groups and equal-width containers',
        },
        content: {
          zh: 'FlowLayout 支持 `containerHeight: "match-largest"` 与 `containerWidth: "match-largest"`，可统一直接子 Group 高度或同级容器宽度，并配合 `itemWidth: "fill"` 分配剩余空间；`excludeFromBounds` 支持局部排除直接子项的占位贡献。',
          en: 'FlowLayout supports `containerHeight: "match-largest"` and `containerWidth: "match-largest"` to equalize sibling Groups or containers, pairing with `itemWidth: "fill"` to share spare space; `excludeFromBounds` excludes direct children from parent footprint calculation.',
        },
      },
      {
        label: { zh: '待发布 · 端点选侧与自动等分', en: 'Unreleased · Endpoint sides and automatic spacing' },
        content: {
          zh: 'Edge 的 `source` / `target` 支持 `{ id, side?, overlap? }` 或固定 `anchor`；`separate` 在同侧按 i/(n+1) 分配独立落点，`allow` 共用落点，固定锚点不移动。自定义布局声明 `endpointPlacement` 并通过 `resolveEndpoint` 查询真实 Core 边界。',
          en: 'Edge `source`/`target` accept `{ id, side?, overlap? }` or a fixed `anchor`. `separate` assigns i/(n+1) slots per side, `allow` shares a slot, and fixed anchors stay put. Custom layouts declare `endpointPlacement` and query real Core boundaries via `resolveEndpoint`.',
        },
      },
      {
        label: { zh: '待发布 · 多路由与避障诊断', en: 'Unreleased · Multi-kind routing and obstacle diagnostics' },
        content: {
          zh: '支持 `straight`、`orthogonal`（含自动避让与显式 `turnPosition`）、`-|` / `|-` 单折角、`bend`、`curve` / `cubic` 贝塞尔与 `smooth` 过点样条，并公开 `routeFlowRelations` 供自定义布局复用；冲突时保留最佳路线并发出带源路径的警告。',
          en: 'Supports `straight`, `orthogonal` (auto-avoidance and explicit `turnPosition`), `-|`/`|-` elbows, `bend`, `curve`/`cubic` Beziers, and `smooth` through-point splines, plus public `routeFlowRelations` for custom layouts. Conflicts retain the best route and emit source-located warnings.',
        },
      },
      {
        label: { zh: '统一主题、布局扩展与三入口等价', en: 'Unified theme, layout extensions, and entry parity' },
        content: {
          zh: '同名 Theme Definition 生成稀疏默认，`defaultLink` / `defaultFlow` 逐层覆盖；内置 `layered` 与自定义同步 Layout Definition 共用注册、能力预检、输出校验与 `FlowDiagramArtifact`。Direct IR、Vanilla 与 React JSX 归一化为同一 Source。',
          en: 'Same-name Theme Definitions provide sparse defaults overridden by `defaultLink` and `defaultFlow`. Built-in `layered` and custom synchronous Layout Definitions share one registry, capability preflight, output validator, and `FlowDiagramArtifact`. Direct IR, Vanilla, and React JSX normalize to one Source.',
        },
      },
      {
        label: { zh: 'Node.js 22', en: 'Node.js 22' },
        content: {
          zh: '最低 Node.js 版本为 22.12.0。',
          en: 'Minimum supported Node.js version is 22.12.0.',
        },
      },
    ],
  },
];

/** Link v0.1 里程碑 */
export const linkV01: Release = {
  minor: 'v0.1',
  stableDate: null,
  packages: [
    {
      pkg: '@retikz/link',
      version: 'v0.1',
      description: {
        zh: 'LLM-first Flow Source、Definition registry、自动布局 / 路由、Core 下沉与 renderer-neutral artifact。',
        en: 'LLM-first Flow Sources, Definition registries, automatic layout/routing, direct Core lowering, and renderer-neutral artifacts.',
      },
      highlights: [
        {
          label: { zh: '站点逻辑图闭环', en: 'Site logic-diagram closure' },
          content: {
            zh: '`FlowDiagramSchema`、Flow Theme / Layout Definitions、内置 `layered`、单次编排与 artifact 组成同一 `/flow` 公共入口，可从节点、分组、边与少量约束确定性推导完整图。',
            en: '`FlowDiagramSchema`, Flow Theme/Layout Definitions, built-in `layered`, single-pass orchestration, and artifacts share one `/flow` public entry and deterministically derive a complete diagram from nodes, groups, edges, and a small set of constraints.',
          },
        },
      ],
      subVersions: [...linkMilestones],
    },
    {
      pkg: '@retikz/link-react',
      version: 'v0.1',
      description: {
        zh: 'FlowDiagram 的 React authoring 入口，提供 standalone host 与 embedded composite。',
        en: 'React authoring for FlowDiagram with standalone-host and embedded-composite modes.',
      },
      highlights: [
        {
          label: { zh: '声明式 Flow 组件', en: 'Declarative Flow components' },
          content: {
            zh: '`FlowDiagram`、单项 `FlowNode` / `FlowEdge`、可追加或用 `complete` 声明完整清单的 `FlowNodes` / `FlowEdges`、`FlowGroup` 与 `FlowLayout` 归一化为同一 Source；standalone 复用 Layout host，embedded 只贡献 composite。',
            en: '`FlowDiagram`, individual `FlowNode` / `FlowEdge`, additive or `complete` `FlowNodes` / `FlowEdges` lists, `FlowGroup`, and `FlowLayout` normalize into the same Source; standalone mode reuses the Layout host while embedded mode contributes only a composite.',
          },
        },
      ],
      subVersions: [...linkMilestones],
    },
    {
      pkg: '@retikz/link-vanilla',
      version: 'v0.1',
      description: {
        zh: 'FlowDiagram 的无框架 builder、normalize 与 InputEmbed adapter。',
        en: 'Framework-free FlowDiagram builders, normalization, and InputEmbed adapters.',
      },
      highlights: [
        {
          label: { zh: 'Vanilla 与 Direct IR 同源', en: 'Vanilla and Direct IR share one source' },
          content: {
            zh: '`flowDiagram()` 与 `flowDiagramInputEmbedAdapter` 只组装 `IRFlowDiagram` 并复用 Link provider contribution，不在 adapter 中维护布局、测量、主题或 catalog。',
            en: '`flowDiagram()` and `flowDiagramInputEmbedAdapter` only assemble `IRFlowDiagram` and reuse the Link provider contribution, keeping layout, measurement, themes, and catalogs out of the adapter.',
          },
        },
      ],
      subVersions: [...linkMilestones],
    },
  ],
};
