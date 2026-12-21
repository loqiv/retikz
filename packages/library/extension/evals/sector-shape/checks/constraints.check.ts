import { it, expect } from 'vitest';

import { suite } from '../suite';

it('逐字段合法但违反组合约束时拒绝答案', () => {
  expect(
    suite.grade(suite.cases[0], JSON.stringify({ innerRadius: 11, outerRadius: 10, startAngle: 0, endAngle: 90 })),
  ).toMatchObject({ schemaValid: false, success: false });
});
