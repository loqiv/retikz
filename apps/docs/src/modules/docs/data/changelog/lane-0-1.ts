import type { Release, SubVersion } from '../types';

const laneMilestones: Array<SubVersion> = [
  {
    version: 'alpha.1',
    date: '2026-12-16',
    summary: {
      zh: '首次发布 Lane package family，独立承接 Branch 分支图与多轨道演进布局能力。',
      en: 'First Lane package-family release, owning Branch diagrams and multi-lane progression layout.',
    },
    items: [
      {
        label: { zh: '待发布 · 拆包迁移与 Branch 分支图', en: 'Unreleased · Package split and Branch diagrams' },
        content: {
          zh: '由原 `@retikz/diagram` 拆分并独立提供 `@retikz/lane/branch`、`@retikz/lane-vanilla/branch` 与 `@retikz/lane-react/branch`（`namespace: "lane"`），以有序节点路径表达主线、分叉与汇合，移除 `@retikz/graph` 依赖并直接下沉到 Core `Path` 与 `Node`。',
          en: 'Split from legacy `@retikz/diagram` into standalone `@retikz/lane/branch`, `@retikz/lane-vanilla/branch`, and `@retikz/lane-react/branch` (`namespace: "lane"`) for ordered main paths, forks, and merges, removing `@retikz/graph` and lowering directly to Core `Path` and `Node`.',
        },
      },
    ],
  },
];

/** Lane v0.1 里程碑 */
export const laneV01: Release = {
  minor: 'v0.1',
  stableDate: null,
  packages: [
    {
      pkg: '@retikz/lane',
      version: 'v0.1',
      description: {
        zh: '多轨道演进图形（Branch 分支图等）的 JSON Source、轨道布局引擎与 renderer-neutral artifact。',
        en: 'JSON Sources, lane-based progression layout engine, and renderer-neutral artifacts for Branch and lane diagrams.',
      },
      highlights: [
        {
          label: { zh: '分支与轨道布局', en: 'Branch and lane layout' },
          content: {
            zh: '`BranchDiagramSchema` 与内置轨道布局统一处理共享节点、四向轨道与参考路由 artifact。',
            en: '`BranchDiagramSchema` and built-in lane layout handle shared nodes, four-direction lanes, and reference-route artifacts.',
          },
        },
      ],
      subVersions: [...laneMilestones],
    },
    {
      pkg: '@retikz/lane-react',
      version: 'v0.1',
      description: {
        zh: 'BranchDiagram 的 React authoring 入口，提供 standalone host 与 embedded composite。',
        en: 'React authoring for BranchDiagram with standalone-host and embedded-composite modes.',
      },
      highlights: [
        {
          label: { zh: '声明式 Branch 组件', en: 'Declarative Branch components' },
          content: {
            zh: '`BranchDiagram`、`BranchNode`、`BranchNodes`、`Branch` 与 `Branches` 归一化为同一 Source。',
            en: '`BranchDiagram`, `BranchNode`, `BranchNodes`, `Branch`, and `Branches` normalize into the same Source.',
          },
        },
      ],
      subVersions: [...laneMilestones],
    },
    {
      pkg: '@retikz/lane-vanilla',
      version: 'v0.1',
      description: {
        zh: 'BranchDiagram 的无框架 builder、normalize 与 InputEmbed adapter。',
        en: 'Framework-free BranchDiagram builders, normalization, and InputEmbed adapters.',
      },
      highlights: [
        {
          label: { zh: 'Vanilla 与 Direct IR 同源', en: 'Vanilla and Direct IR share one source' },
          content: {
            zh: '`branchDiagram()` 与 `branchDiagramInputEmbedAdapter` 只组装 `IRBranchDiagram` 并复用 Lane provider contribution。',
            en: '`branchDiagram()` and `branchDiagramInputEmbedAdapter` assemble `IRBranchDiagram` and reuse the Lane provider contribution.',
          },
        },
      ],
      subVersions: [...laneMilestones],
    },
  ],
};
