import type { CodeMethodSchema } from '@retikz/standard/block';

import type { SubjectCase } from '../../subject';

export const cases: Array<SubjectCase<typeof CodeMethodSchema>> = [
  {
    id: 'codeMethod-steps',
    task: '方法名 run，标识 m。签名说明 S，唯一参数 x，类型文本 T，说明 D，可选，返回类型 R。逻辑标识 l，标题 L，按步骤先读后写，步骤文字分别为读、写。',
    expected: {
      name: 'run',
      id: 'm',
      signature: {
        description: 'S',
        parameters: [{ name: 'x', typeText: 'T', description: 'D', optional: true }],
        returnType: 'R',
      },
      logic: { id: 'l', title: 'L', body: { kind: 'steps', steps: ['读', '写'] } },
    },
    wrong: { logic: { id: 'l', title: 'L', body: { kind: 'steps', steps: ['写', '读'] } } },
  },
  {
    id: 'codeMethod-empty',
    task: '方法 f，签名明确无参数，逻辑正文是单段文本 reset。',
    expected: { name: 'f', signature: { parameters: [] }, logic: { body: { kind: 'text', text: 'reset' } } },
    wrong: { signature: {} },
  },
  {
    id: 'codeMethod-unspecified',
    task: '方法 g，签名全部未指定。',
    expected: { name: 'g', signature: {} },
    wrong: { signature: { parameters: [] } },
    mustOmit: ['signature.parameters'],
  },
];
