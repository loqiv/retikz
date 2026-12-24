import { describe, expect, it } from 'vitest';

import {
  createCartesianCoordinate,
  createCartesian1DCoordinate,
  createPolarCoordinate,
  createPolar1DCoordinate,
  resolvePlotScaleRegistry,
} from '../../../src/providers';
import type { InputPolarCoordinate } from '../../../src/providers';
import { resolvePositionScale } from '../../../src/resolve/scale';

const registry = resolvePlotScaleRegistry();
const scale = resolvePositionScale({ type: 'linear', name: 'x', domain: [0, 360] }, [0, 360], [0, 360], { registry });
const polarInput: InputPolarCoordinate = {
  center: [0, 0],
  innerRadius: 0,
  outerRadius: 100,
  startAngle: 0,
  endAngle: 360,
  interpolation: 'chord',
  angularSkeleton: [0, 90, 180, 270],
  primary: { ...scale, step: 90 },
  secondary: scale,
};

describe('映射角色局部切线', () => {
  it('直角坐标方向来自映射后参数，与数据 scale 顺序无关', () => {
    const reversed = resolvePositionScale({ type: 'linear', name: 'r', domain: [0, 360] }, [0, 360], [360, 0], {
      registry,
    });
    expect(createCartesianCoordinate(reversed, scale).tangentAt?.('x', [90, 50])).toEqual([1, 0]);
    const horizontal = createCartesian1DCoordinate(scale, 0, [0, 0]);
    expect(horizontal.angle).toBe(0);
    expect(horizontal.origin).toEqual([0, 0]);
    expect(horizontal.tangentAt?.('x', [20])?.[0]).toBeCloseTo(1);
    expect(horizontal.tangentAt?.('x', [20])?.[1]).toBeCloseTo(0);

    const verticalUp = createCartesian1DCoordinate(scale, -90, [10, 100]);
    expect(verticalUp.angle).toBe(-90);
    expect(verticalUp.origin).toEqual([10, 100]);
    expect(verticalUp.projectMappedRoles([0])).toEqual([10, 100]);
    expect(verticalUp.tangentAt?.('x', [20])?.[0]).toBeCloseTo(0);
    expect(verticalUp.tangentAt?.('x', [20])?.[1]).toBeCloseTo(-1);

    const slanted = createCartesian1DCoordinate(scale, 30, [5, 5]);
    expect(slanted.tangentAt?.('x', [20])?.[0]).toBeCloseTo(Math.cos(Math.PI / 6));
    expect(slanted.tangentAt?.('x', [20])?.[1]).toBeCloseTo(Math.sin(Math.PI / 6));
    expect(slanted.placementBoundary.unitNormal('x', [20])?.[0]).toBeCloseTo(Math.cos(Math.PI / 6));
    expect(slanted.placementBoundary.unitNormal('x', [20])?.[1]).toBeCloseTo(Math.sin(Math.PI / 6));

    const reversed1D = createCartesian1DCoordinate(scale, 180, [100, 0]);
    expect(reversed1D.tangentAt?.('x', [20])?.[0]).toBeCloseTo(-1);
    expect(reversed1D.tangentAt?.('x', [20])?.[1]).toBeCloseTo(0);
  });

  it('一维极坐标与二维圆弧方向一致，圆心角向无定义', () => {
    const frame = createPolar1DCoordinate({
      center: [0, 0],
      radius: 10,
      startAngle: 0,
      endAngle: 360,
      continuousAngle: true,
      primary: scale,
    });
    expect(frame.tangentAt?.('x', [90])?.[0]).toBeCloseTo(-10);
    expect(frame.tangentAt?.('x', [90])?.[1]).toBeCloseTo(0);
    expect(createPolarCoordinate({ ...polarInput, interpolation: 'polar' }).tangentAt?.('x', [90, 0])).toBeNull();
  });

  it('chord 段内使用弦切向，顶点与闭合接缝不冒充圆弧方向', () => {
    const frame = createPolarCoordinate(polarInput);
    const tangent = frame.tangentAt?.('x', [30, 50]);
    expect(tangent?.[0]).toBeCloseTo(-Math.SQRT1_2);
    expect(tangent?.[1]).toBeCloseTo(Math.SQRT1_2);
    expect(frame.tangentAt?.('x', [90, 50])).toBeNull();
    expect(frame.tangentAt?.('x', [0, 50])).toBeNull();
    const radial = frame.tangentAt?.('y', [30, 50]);
    expect(radial?.[0]).toBeCloseTo(2 / 3);
    expect(radial?.[1]).toBeCloseTo(1 / 3);
  });

  it('反向 sweep 仍按映射后角参数递增定义方向', () => {
    const frame = createPolarCoordinate({
      ...polarInput,
      startAngle: 360,
      endAngle: 0,
      angularSkeleton: [360, 270, 180, 90],
    });
    expect(frame.tangentAt?.('x', [30, 50])?.[0]).toBeCloseTo(-Math.SQRT1_2);
    expect(frame.tangentAt?.('x', [30, 50])?.[1]).toBeCloseTo(Math.SQRT1_2);
  });
});
