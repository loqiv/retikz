import { describe, expect, it } from 'vitest';

import { ChainSchema } from '../../src/collection/chain';

const base = { namespace: 'standard', type: 'chain' };

describe('ChainSchema 契约', () => {
  it('嵌套骨架错误指向原始数组路径，支持计数/符号/递归分叉并拒绝非法结构', () => {
    const invalid = ChainSchema.safeParse({
      ...base,
      skeleton: { items: ['A', { branches: [[{ branches: [['B'], ['C']] }, 'D'], ['E']] }, 'F'] },
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues).toContainEqual(
        expect.objectContaining({ path: ['skeleton', 'items', 1, 'branches', 0, 0] }),
      );
    }

    for (const skeleton of [
      { count: 0 },
      { labels: ['A', ''] },
      { items: ['A', { branches: [['B'], ['C', 'D']] }, 'E'] },
    ]) {
      const parsed = ChainSchema.parse({ ...base, skeleton });
      expect(ChainSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    }

    for (const skeleton of [
      { count: 2, labels: ['A'] },
      { items: [{ branches: [['A'], ['B']] }, 'C'] },
      { items: ['A', { branches: [[], ['B']] }, 'C'] },
      { items: ['A', { branches: [['B']] }, 'C'] },
    ]) {
      expect(ChainSchema.safeParse({ ...base, skeleton }).success).toBe(false);
    }
    expect(ChainSchema.safeParse({ ...base, skeleton: { count: 2 }, data: [] }).success).toBe(false);
  });

  it('校验 branchAlign 下标范围、禁止连接 path.children，并限制 fraction 仅属三段路由', () => {
    expect(
      ChainSchema.safeParse({
        ...base,
        skeleton: { items: ['A', { branches: [['B'], ['C']] }, 'D'] },
        layout: { branchAlign: { branch: 2 } },
      }).success,
    ).toBe(false);
    expect(ChainSchema.safeParse({ ...base, items: [], defaultConnection: { path: { children: [] } } }).success).toBe(
      false,
    );

    for (const route of ['-|-', '|-|']) {
      const source = { ...base, items: [], defaultConnection: { route, fraction: 1 } };
      expect(ChainSchema.parse(JSON.parse(JSON.stringify(ChainSchema.parse(source))))).toEqual(
        ChainSchema.parse(source),
      );
      for (const fraction of [-0.1, 1.1]) {
        expect(ChainSchema.safeParse({ ...source, defaultConnection: { route, fraction } }).success).toBe(false);
      }
    }

    for (const connection of [
      { fraction: 0.25 },
      ...['auto', 'straight', '|-', '-|'].map(route => ({ route, fraction: 0.25 })),
    ]) {
      expect(ChainSchema.safeParse({ ...base, items: [], defaultConnection: connection }).success).toBe(false);
      expect(
        ChainSchema.safeParse({
          ...base,
          items: [
            'A',
            { kind: 'parallel', defaultConnection: connection, branches: [{ items: ['B'] }, { items: ['C'] }] },
            'D',
          ],
        }).success,
      ).toBe(false);
    }
  });

  it('并行块缺少相邻单元格或主分支索引越界时报告具体索引与范围', () => {
    const missingBefore = ChainSchema.safeParse({
      ...base,
      items: [{ kind: 'parallel', branches: [{ items: ['B'] }, { items: ['C'] }] }, 'D'],
    });
    expect(missingBefore.success).toBe(false);
    if (!missingBefore.success) {
      expect(missingBefore.error.issues[0]?.message).toContain('missing cell before index 0');
    }

    const outOfRange = ChainSchema.safeParse({
      ...base,
      items: [
        'A',
        { kind: 'parallel', layout: { branchAlign: { branch: 3 } }, branches: [{ items: ['B'] }, { items: ['C'] }] },
        'D',
      ],
    });
    expect(outOfRange.success).toBe(false);
    if (!outOfRange.success) {
      expect(outOfRange.error.issues[0]?.message).toContain('3');
      expect(outOfRange.error.issues[0]?.message).toContain('0..1');
    }
  });
});
