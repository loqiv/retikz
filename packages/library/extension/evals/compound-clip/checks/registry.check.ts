import { CompoundClipSchema } from '@retikz/extension';
import { expect, it } from 'vitest';

import { suite } from '../suite';

it('checks a grandchild against the selected definition, not the open parameter bag', () => {
  const input = {
    kind: 'compound',
    params: {
      children: [{ kind: 'compound', params: { children: [{ kind: 'circle', params: { cx: 1, cy: 2, r: -4 } }] } }],
    },
  };
  expect(CompoundClipSchema.safeParse(input).success).toBe(true);
  expect(suite.grade(suite.cases[0], JSON.stringify(input))).toMatchObject({ schemaValid: false, success: false });
});

it('嵌套裁剪题保留子组配置，不把子组绕组当作最终资源规则', () => {
  const item = suite.cases.find(c => c.id === 'compound-nested')!;
  const input = JSON.stringify(item.expected, (key, value: unknown) =>
    key === 'fillRule' && value === 'nonzero' ? 'evenodd' : value,
  );
  expect(suite.grade(item, input)).toMatchObject({ schemaValid: true, success: false });
});
