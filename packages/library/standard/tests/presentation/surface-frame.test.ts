import { naturalLayoutProposal } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { calculateSurfaceContentProposal, layoutSurfaceFrame } from '../../src/presentation';

describe('Surface 数值盒模型', () => {
  const content = { allocationBounds: { x: -5, y: 4, width: 120, height: 60 }, slotSize: { width: 24, height: 12 } };
  const frame = { padding: { top: 2, right: 3, bottom: 4, left: 5 } };

  it('向下扣除内边距，向上按槽尺寸而非溢出实体尺寸定位局部原点', () => {
    const proposal = { x: { kind: 'exact' as const, value: 32 }, y: { kind: 'range' as const, min: 4, max: 26 } };
    expect(calculateSurfaceContentProposal(frame, proposal)).toEqual({
      x: { kind: 'exact', value: 24 },
      y: { kind: 'range', min: 0, max: 20 },
    });
    expect(layoutSurfaceFrame(frame, proposal, content)).toEqual({
      allocationBounds: { x: 0, y: 0, width: 32, height: 18 },
      translation: { x: 10, y: -2 },
    });
  });

  it('外框装饰按同一分配区域生成，圆角半径钳制为短边一半', () => {
    const decorated = {
      ...frame,
      background: { fill: 'red' as const },
      border: { stroke: 'blue' as const },
      overflow: 'clip' as const,
    };
    const actual = layoutSurfaceFrame({ ...decorated, cornerRadius: 100 }, naturalLayoutProposal, content);
    expect(actual).toEqual(layoutSurfaceFrame({ ...decorated, cornerRadius: 9 }, naturalLayoutProposal, content));
    expect(actual.background?.zIndex).toBe(-1);
    expect(actual.border?.zIndex).toBe(1);
    expect(actual.clip).toBeDefined();
  });

  it.each([
    { kind: 'exact' as const, value: 7 },
    { kind: 'range' as const, min: 0, max: 7 },
  ])('拒绝小于内边距的约束 %j', x => {
    const proposal = { ...naturalLayoutProposal, x };
    expect(() => calculateSurfaceContentProposal(frame, proposal)).toThrow(/padding/);
    expect(() => layoutSurfaceFrame(frame, proposal, content)).toThrow(/padding/);
  });
});
