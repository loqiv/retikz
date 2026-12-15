import { LayoutAxisProposalKind, LayoutIntrinsicMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import * as layoutExports from '../../src';
import {
  LAYOUT_MAX_TRACKS_PER_AXIS,
  compileFlexLayout,
  compileTrackLayout,
  contentRectOf,
  placeLayoutChild,
  replayLayoutChildren,
  calculateLayoutAxisSize,
} from '../../src';

describe('Layout 公共布局组合契约', () => {
  it('公开规范编译器与原子布局助手，不再导出独立流式定位 API', () => {
    expect(compileFlexLayout).toBeTypeOf('function');
    expect(compileTrackLayout).toBeTypeOf('function');
    expect(contentRectOf).toBeTypeOf('function');
    expect(calculateLayoutAxisSize).toBeTypeOf('function');
    expect(placeLayoutChild).toBeTypeOf('function');
    expect(replayLayoutChildren).toBeTypeOf('function');
    expect(LAYOUT_MAX_TRACKS_PER_AXIS).toBe(10_000);

    const exportNames = Object.keys(layoutExports);
    expect(exportNames.some(name => name.includes('TrackFlow'))).toBe(false);
    expect(exportNames.some(name => name.includes('PairedFlow') || name.includes('pairedFlow'))).toBe(false);
    expect(exportNames).not.toContain('GRID_LAYOUT_MAX_TRACKS_PER_AXIS');
    expect(exportNames).not.toContain('GridTrackSchema');
    expect(exportNames).not.toContain('GridTrackBreadthSchema');
  });

  it('保留规范几何和故障语义', () => {
    expect(contentRectOf({ x: 0, y: 0, width: 10, height: 6 }, { top: 4, right: 8, bottom: 4, left: 7 })).toEqual({
      x: 7,
      y: 4,
      width: 0,
      height: 0,
    });
    expect(() =>
      calculateLayoutAxisSize({
        axis: 'x',
        policy: { kind: 'fill' },
        proposal: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
        minimumContribution: 0,
        naturalContribution: 0,
      }),
    ).toThrow('Layout fill requires a finite parent allocation on x');
  });
});
