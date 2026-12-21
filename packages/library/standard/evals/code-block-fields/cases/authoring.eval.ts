import type { CodeBlockFieldsSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof CodeBlockFieldsSchema>> = [
  {
    id: 'codeBlockFields-shell',
    task: '自定义实体公共外框名 C，强调色 red，备注 R，图标和尾饰保持缺省。',
    expected: { name: 'C', color: 'red', note: 'R' },
    wrong: { note: 'D' },
    mustOmit: ['icon', 'trail'],
  },

  {
    id: 'codeBlockFields-art',
    task: '只给自定义代码块公共字段，名称 C，说明 D，图标用原点文字节点 A，显式隐藏尾饰。',
    expected: { name: 'C', description: 'D', icon: { type: 'node', position: [0, 0], text: 'A' }, trail: null },
    wrong: { icon: null, trail: { type: 'node', position: [0, 0], text: 'A' } },
  },
  {
    id: 'codeBlockFields-none',
    task: '名称 C，隐藏图标，尾饰用原点文字节点 B。',
    expected: { name: 'C', icon: null, trail: { type: 'node', position: [0, 0], text: 'B' } },
    wrong: { trail: null },
  },
];
