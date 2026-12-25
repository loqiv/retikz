import { resolveScale } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import { createDomainPaddingScale, rebuildPositionScale } from '../../src/resolve/scale/mapping';
import { solveMarkPadding } from '../../src/resolve/scale/mark-padding';

describe('Plot scale padding 映射适配', () => {
  it('连续留白在非钳位参数空间扩域，重建保留原映射', () => {
    const mapping = resolveScale(
      { kind: 'linear', domain: [0, 10], range: [0, 100], params: { clamp: true } },
      { values: [] },
    );
    const padding = createDomainPaddingScale(mapping, 'test', { continuity: 'continuous', allowsBaseline: true });
    expect(padding.normalize(20)).toBe(2);
    const padded = padding.createScale({ lower: 0.1, upper: 0.1 }, [0, 100]);
    expect(padded.coordinate(0)).toBeCloseTo(10);
    expect(padded.coordinate(10)).toBeCloseTo(90);
    expect(mapping.map(0)).toBe(0);
    const resized = rebuildPositionScale(padded, [0, 200]);
    expect(padded.coordinate(0)).toBeCloseTo(10);
    expect(resized.coordinate(0)).toBeCloseTo(20);
  });

  it('平方根留白保留非负域和屏幕外缘', () => {
    const mapping = resolveScale({ kind: 'sqrt', domain: [0, 100], range: [0, 100] }, { values: [] });
    const padded = createDomainPaddingScale(mapping, 'test', {
      continuity: 'continuous',
      allowsBaseline: false,
    }).createScale({ lower: 0.1, upper: 0.1 }, [0, 100]);
    expect(padded.domain()[0]).toBe(0);
    expect(padded.coordinate(0)).toBeCloseTo(10);
    expect(padded.coordinate(100)).toBeCloseTo(90);
    const resized = rebuildPositionScale(padded, [0, 200]);
    expect(padded.coordinate(0)).toBeCloseTo(10);
    expect(resized.coordinate(0)).toBeCloseTo(20);
  });

  it('径向留白在面积参数空间求解', () => {
    const mapping = resolveScale({ kind: 'radial', domain: [0, 100], range: [0, 100] }, { values: [] });
    const padding = createDomainPaddingScale(mapping, 'test', {
      continuity: 'continuous',
      allowsBaseline: true,
      padding: 'radial',
    });
    expect(padding.normalize(25)).toBe(0.25);
    expect(padding.parameter?.(50, [0, 100])).toBe(0.25);
    expect(padding.createScale({ lower: 0.1, upper: 0.1 }, [0, 100]).coordinate(0)).toBeCloseTo(Math.sqrt(1000));
  });

  it('时间留白保留亚毫秒投影精度和 UTC 刻度语义', () => {
    const mapping = resolveScale({ kind: 'time', domain: [0, 1], range: [0, 100] }, { values: [] });
    const padded = createDomainPaddingScale(mapping, 'test', {
      continuity: 'continuous',
      allowsBaseline: true,
      tickKind: 'temporal',
    }).createScale({ lower: 0.1, upper: 0.1 }, [0, 100]);
    expect(padded.domain()).toEqual([-0.125, 1.125]);
    expect(padded.coordinate(0)).toBeCloseTo(10);
    expect(padded.coordinate(1)).toBeCloseTo(90);
    expect(padded.tickKind).toBe('temporal');
  });

  it('分类留白改变范围与带宽，不增加类别', () => {
    const mapping = resolveScale({ kind: 'band', domain: ['a', 'b'], range: [0, 100] }, { values: [] });
    const padded = createDomainPaddingScale(mapping, 'test', {
      continuity: 'discrete',
      allowsBaseline: true,
    }).createScale({ lower: 0.1, upper: 0.1 }, [0, 100]);
    expect(padded.domain()).toEqual(['a', 'b']);
    expect(padded.coordinate('a')).toBe(30);
    expect(padded.bandwidth).toBe(40);
  });
});

describe('逐点留白约束求解', () => {
  const samples = [
    { position: 0, lower: 0.02, upper: 0.02 },
    { position: 0.5, lower: 0.3, upper: 0.3 },
    { position: 1, lower: 0.02, upper: 0.02 },
  ];

  it('中央大点不迫使两端采用最大半径', () => {
    const result = solveMarkPadding(samples, {}, 0.0001);

    expect(result.lower).toBeLessThan(0.021);
    expect(result.upper).toBeLessThan(0.021);

    for (const sample of samples) {
      const position = result.lower + sample.position * (1 - result.lower - result.upper);

      expect(position).toBeGreaterThanOrEqual(sample.lower);
      expect(position).toBeLessThanOrEqual(1 - sample.upper);
    }

    expect(solveMarkPadding([...samples].reverse(), {}, 0.0001)).toEqual(result);
  });

  it('靠内的大点也参与边缘约束', () => {
    const result = solveMarkPadding([...samples, { position: 0.05, lower: 0.2, upper: 0.2 }], {}, 0.0001);

    expect(result.lower + 0.05 * (1 - result.lower - result.upper)).toBeGreaterThanOrEqual(0.2);
  });

  it('显式零关闭该端保护，另一端仍求解', () => {
    const result = solveMarkPadding(samples, { lower: 0 }, 0.0001);

    expect(result.lower).toBe(0);
    expect(result.upper).toBeGreaterThanOrEqual(0.02);
  });

  it('空集不产生自动留白', () => {
    expect(solveMarkPadding([], {}, 0.0001)).toEqual({ lower: 0, upper: 0 });
  });

  it('恰好填满宽度的中央点保持可行', () => {
    expect(solveMarkPadding([{ position: 0.5, lower: 0.5, upper: 0.5 }], {}, 0.0001)).toEqual({ lower: 0, upper: 0 });
  });

  it('无法容纳的点明确失败', () => {
    expect(() => solveMarkPadding([{ position: 0.5, lower: 0.6, upper: 0.6 }], {}, 0.0001)).toThrow(/feasible/);
  });
});
