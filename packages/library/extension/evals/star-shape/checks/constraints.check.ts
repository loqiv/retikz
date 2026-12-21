import { it, expect } from 'vitest';

import { suite } from '../suite';

it('逐字段合法但违反组合约束时拒绝答案', () => {
  expect(suite.grade(suite.cases[0], JSON.stringify({ points: 7, innerRadius: 10, outerRadius: 10 }))).toMatchObject({
    schemaValid: false,
    success: false,
  });
});
