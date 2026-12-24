import { describe, expect, it } from 'vitest';

import { pointsToCurveSteps } from '../../../src/providers/mark/features/path-curve';
import { PathCurve } from '../../../src/schemas';

describe('pointsToCurveSteps basis 样条', () => {
  it('两点退化为直线段', () => {
    const steps = pointsToCurveSteps(
      [
        [0, 0],
        [10, 20],
      ],
      false,
      PathCurve.Basis,
    );

    expect(steps).toEqual([
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [10, 20] },
    ]);
  });

  it('三点生成完整首尾衔接且无重复段的 B 样条', () => {
    const steps = pointsToCurveSteps(
      [
        [0, 0],
        [6, 12],
        [12, 0],
      ],
      false,
      PathCurve.Basis,
    );

    expect(steps).toEqual([
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [1, 2] },
      { type: 'step', kind: 'cubic', control1: [2, 4], control2: [4, 8], to: [6, 8] },
      { type: 'step', kind: 'cubic', control1: [8, 8], control2: [10, 4], to: [11, 2] },
      { type: 'step', kind: 'line', to: [12, 0] },
    ]);
  });

  it('四点与五点推进所有内部控制点且首段不重复', () => {
    const four = pointsToCurveSteps(
      [
        [0, 0],
        [6, 12],
        [12, 12],
        [18, 0],
      ],
      false,
      PathCurve.Basis,
    );

    expect(four).toEqual([
      { type: 'step', kind: 'move', to: [0, 0] },
      { type: 'step', kind: 'line', to: [1, 2] },
      { type: 'step', kind: 'cubic', control1: [2, 4], control2: [4, 8], to: [6, 10] },
      { type: 'step', kind: 'cubic', control1: [8, 12], control2: [10, 12], to: [12, 10] },
      { type: 'step', kind: 'cubic', control1: [14, 8], control2: [16, 4], to: [17, 2] },
      { type: 'step', kind: 'line', to: [18, 0] },
    ]);

    const five = pointsToCurveSteps(
      [
        [0, 0],
        [6, 6],
        [12, 12],
        [18, 6],
        [24, 0],
      ],
      false,
      PathCurve.Basis,
    );
    const cubics = five?.filter(step => step.kind === 'cubic') ?? [];
    expect(cubics).toHaveLength(4);
    expect(cubics[0]?.to).toEqual([6, 6]);
    expect(cubics[1]?.to).toEqual([12, 10]);
    expect(cubics[2]?.to).toEqual([18, 6]);
    expect(cubics[3]?.to).toEqual([23, 1]);
  });
});
