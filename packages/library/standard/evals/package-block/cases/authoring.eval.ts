import type { PackageBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof PackageBlockSchema>> = [
  {
    id: 'packageBlock-entry',
    task: '包 lib，依赖字符串 dep，入口 ./ui 标识 ui、详情 view、纵排，子模块字符串 render，公开导出字符串 draw，入口区排在依赖区之前，按此列出两区。',
    expected: {
      namespace: 'standard',
      type: 'packageBlock',
      name: 'lib',
      dependencies: ['dep'],
      entries: [{ name: './ui', id: 'ui', value: 'view', direction: 'column' }],
      modules: ['render'],
      exports: ['draw'],
      sectionOrder: ['entries', 'dependencies'],
    },
    wrong: { sectionOrder: ['dependencies', 'entries'] },
  },
  {
    id: 'packageBlock-bare',
    task: '包 lib，仅明确无公开导出。',
    expected: { namespace: 'standard', type: 'packageBlock', name: 'lib', exports: [] },
    wrong: { exports: ['lib'] },
  },
];
