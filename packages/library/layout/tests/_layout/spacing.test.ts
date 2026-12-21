import { describe, expect, it } from 'vitest';

import { sortLayoutSpacing } from '../../src/_layout/artifact';

describe('布局间距', () => {
  it('按轴、物理坐标、种类和稳定生成顺序对间距进行排序', () => {
    const firstDistributed = {
      kind: 'distributed',
      axis: 'x',
      bounds: { x: 0, y: 0, width: 1, height: 2 },
    } as const;
    const secondDistributed = {
      kind: 'distributed',
      axis: 'x',
      bounds: { x: 0, y: 0, width: 2, height: 2 },
    } as const;

    expect(
      sortLayoutSpacing([
        { kind: 'distributed', axis: 'y', bounds: { x: 0, y: 0, width: 2, height: 1 } },
        secondDistributed,
        firstDistributed,
        { kind: 'gap', axis: 'x', bounds: { x: 0, y: 0, width: 1, height: 2 } },
      ]),
    ).toEqual([
      { kind: 'gap', axis: 'x', bounds: { x: 0, y: 0, width: 1, height: 2 } },
      secondDistributed,
      firstDistributed,
      { kind: 'distributed', axis: 'y', bounds: { x: 0, y: 0, width: 2, height: 1 } },
    ]);
  });
});
