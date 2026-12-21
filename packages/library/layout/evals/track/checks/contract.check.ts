import { expect, it } from 'vitest';

import { checkLayoutSuite } from '../../check-suite';
import { suite } from '../suite';

checkLayoutSuite(suite);

it('拒绝仅有空槽的条目和同父重复键（JSON Schema 无法完整表达的约束）', () => {
  const first = suite.cases[0];
  const row = { kind: 'track', key: 'a', slots: [{ type: 'node', position: [0, 0] }] };
  for (const children of [[{ kind: 'track', slots: [null, { child: null }] }], [row, row]]) {
    expect(suite.grade(first, JSON.stringify({ ...first.expected, children })).schemaValid).toBe(false);
  }
});
it('T13 的裸槽必须原样保留给定的开放子图元，不能改名或展开默认值', () => {
  const item = suite.cases.find(c => c.id === 'T13')!;
  for (const slot of [
    { namespace: 'layout', type: 'flexLayout' },
    { namespace: 'layout', type: 'flex', children: [] },
  ]) {
    const answer = { ...item.expected, children: [{ kind: 'track', slots: [slot] }] };
    expect(suite.grade(item, JSON.stringify(answer))).toMatchObject({ schemaValid: true, success: false });
  }
});

it('空槽保留裸写及包装两种表示，不能替换或删除', () => {
  const item = suite.cases.find(c => c.id === 'T02')!;
  const row = item.expected.children![0];
  for (const slots of [[null, row.slots[1]], [row.slots[1]]]) {
    const answer = { ...item.expected, children: [{ ...row, slots }] };
    expect(suite.grade(item, JSON.stringify(answer))).toMatchObject({ schemaValid: true, success: false });
  }
});

it('裸槽与包装槽允许省略节点原点，不接受位移或丢失包装', () => {
  const item = suite.cases.find(c => c.id === 'T01')!;
  const child = { type: 'node', text: 'A' };
  const grade = (slots: Array<unknown>) =>
    suite.grade(item, JSON.stringify({ ...item.expected, children: [{ ...item.expected.children![0], slots }] }));
  const end = { child, justify: 'end' };
  expect(grade([child, null, end]).success).toBe(true);
  expect(grade([{ ...child, position: [1, 0] }, null, end])).toMatchObject({ schemaValid: true, success: false });
  expect(grade([child, null, child])).toMatchObject({ schemaValid: true, success: false });
});
