import type { ModuleBlockSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof ModuleBlockSchema>> = [
  {
    id: 'moduleBlock-scope',
    task: '模块 ui，导入字符串 dep，子模块字符串 icons，公开 draw、详情 fn、横排，内部字符串 helper，隐藏内部区标题。',
    expected: {
      namespace: 'standard',
      type: 'moduleBlock',
      name: 'ui',
      imports: ['dep'],
      modules: ['icons'],
      exports: [{ name: 'draw', value: 'fn', direction: 'row' }],
      internals: ['helper'],
      hiddenSectionTitles: ['internals'],
    },
    wrong: { hiddenSectionTitles: ['exports'] },
  },
  {
    id: 'moduleBlock-exports',
    task: '模块 a，依次公开字符串 b、c，不列出内部实现。',
    expected: { namespace: 'standard', type: 'moduleBlock', name: 'a', exports: ['b', 'c'] },
    wrong: { exports: ['c', 'b'] },
    mustOmit: ['internals'],
  },
];
