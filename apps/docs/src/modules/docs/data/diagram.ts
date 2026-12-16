import type { Section } from './types';
import { DocDifficulty } from './types';

/** Diagram 结构化图形（Link / Lane 职能包族）的文档导航 */
export const diagramSection: Array<Section> = [
  {
    id: 'link',
    label: 'diagram.link',
    navigationDescription: 'diagram.linkNavigationDescription',
    pages: [
      {
        id: 'introduction',
        label: 'common.introduction',
        difficulty: DocDifficulty.Beginner,
        meta: { pageType: 'entry', audience: 'user', sourceOfTruth: 'runtime' },
      },
      {
        id: 'get-start',
        label: 'common.getStart',
        difficulty: DocDifficulty.Beginner,
        meta: { pageType: 'entry', audience: 'user', sourceOfTruth: 'runtime' },
      },
      {
        id: 'design',
        label: 'common.designPhilosophy',
        difficulty: DocDifficulty.Beginner,
        meta: { pageType: 'concept', audience: 'user', sourceOfTruth: 'runtime' },
      },
      {
        id: 'changelog',
        label: 'common.changelog',
        children: [{ id: 'v0-1', label: 'diagram.changelogV01' }],
        meta: {
          pageType: 'release',
          audience: 'user',
          capability: 'link.release',
          sourceOfTruth: 'changelog',
        },
      },
      {
        id: 'flow',
        label: 'diagram.flowDiagram',
        sidebarGroup: 'common.components',
        meta: { pageType: 'group', audience: 'user', sourceOfTruth: 'runtime' },
        children: [
          { id: 'usage', label: 'diagram.basicUsage', difficulty: DocDifficulty.Beginner },
          { id: 'extended', label: 'diagram.extensionUsage', difficulty: DocDifficulty.Beginner },
          {
            id: 'mechanism',
            label: 'common.implementation',
            difficulty: DocDifficulty.Internals,
            meta: { pageType: 'architecture', audience: 'maintainer', sourceOfTruth: 'runtime' },
          },
          {
            id: 'reference',
            label: 'common.apiReference',
            meta: { pageType: 'reference', audience: 'user', sourceOfTruth: 'runtime' },
          },
        ],
      },
    ],
  },
  {
    id: 'lane',
    label: 'diagram.lane',
    navigationDescription: 'diagram.laneNavigationDescription',
    pages: [
      {
        id: 'introduction',
        label: 'common.introduction',
        difficulty: DocDifficulty.Beginner,
        meta: { pageType: 'entry', audience: 'user', sourceOfTruth: 'runtime' },
      },
      {
        id: 'get-start',
        label: 'common.getStart',
        difficulty: DocDifficulty.Beginner,
        meta: { pageType: 'entry', audience: 'user', sourceOfTruth: 'runtime' },
      },
      {
        id: 'design',
        label: 'common.designPhilosophy',
        difficulty: DocDifficulty.Beginner,
        meta: { pageType: 'concept', audience: 'user', sourceOfTruth: 'runtime' },
      },
      {
        id: 'changelog',
        label: 'common.changelog',
        children: [{ id: 'v0-1', label: 'diagram.changelogV01' }],
        meta: {
          pageType: 'release',
          audience: 'user',
          capability: 'lane.release',
          sourceOfTruth: 'changelog',
        },
      },
      {
        id: 'branch',
        label: 'diagram.branchDiagram',
        sidebarGroup: 'common.components',
        meta: { pageType: 'group', audience: 'user', sourceOfTruth: 'runtime' },
        children: [
          { id: 'usage', label: 'diagram.basicUsage', difficulty: DocDifficulty.Beginner },
          { id: 'extended', label: 'diagram.extensionUsage', difficulty: DocDifficulty.Beginner },
          {
            id: 'mechanism',
            label: 'common.implementation',
            difficulty: DocDifficulty.Internals,
            meta: { pageType: 'architecture', audience: 'maintainer', sourceOfTruth: 'runtime' },
          },
          {
            id: 'reference',
            label: 'common.apiReference',
            meta: { pageType: 'reference', audience: 'user', sourceOfTruth: 'runtime' },
          },
        ],
      },
    ],
  },
];
