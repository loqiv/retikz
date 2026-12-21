import { describe, expect, it } from 'vitest';

import { LayoutDistribution } from '../../src';
import { calculateLayoutTracks, calculateLayoutTrackProfiles } from '../../src/_layout/tracks';

describe('GridLayout 轨迹解算器', () => {
  it('单槽轮廓与重复约束走通用分配时一致，含自然值小于下限和容差边界', () => {
    for (const track of [
      { kind: 'content', mode: 'natural' },
      { kind: 'content', mode: 'minimum' },
      { kind: 'fraction', factor: 1 },
      { kind: 'fraction', factor: 2 },
    ] as const)
      for (const finite of [false, true])
        for (const [minimum, natural] of [
          [40, 20],
          [0, 90],
          [1, 1 + Number.EPSILON * 64],
          [1, 1 + Number.EPSILON * 65],
          [Number.EPSILON, 1],
        ]) {
          const slot = { start: 0, span: 1, minimum, natural };
          expect(calculateLayoutTrackProfiles([track], [slot], finite)).toEqual(
            calculateLayoutTrackProfiles([track], [slot, slot], finite),
          );
        }
  });
  it('构建单独的最小和自然轮廓并解析有限分数', () => {
    const tracks = [
      { kind: 'fixed', value: 20 },
      { kind: 'content', mode: 'natural' },
      { kind: 'fraction', factor: 1 },
    ] as const;
    const constraints = [
      { start: 1, span: 1, minimum: 10, natural: 30 },
      { start: 2, span: 1, minimum: 5, natural: 15 },
    ];
    const indefinite = calculateLayoutTracks(tracks, constraints, { gap: 0, distribution: LayoutDistribution.Start });
    const finite = calculateLayoutTracks(tracks, constraints, {
      gap: 0,
      availableSize: 100,
      distribution: LayoutDistribution.Start,
    });

    expect(indefinite.minimumProfile).toEqual([20, 10, 5]);
    expect(indefinite.naturalProfile).toEqual([20, 30, 15]);
    expect(indefinite.sizes).toEqual([20, 30, 15]);
    expect(finite.sizes).toEqual([20, 30, 50]);
  });

  it('独立于编写顺序聚合跨越约束', () => {
    const tracks = [
      { kind: 'content', mode: 'minimum' },
      { kind: 'content', mode: 'minimum' },
    ] as const;
    const forward = calculateLayoutTracks(
      tracks,
      [
        { start: 0, span: 2, minimum: 40, natural: 70 },
        { start: 0, span: 2, minimum: 50, natural: 80 },
      ],
      { gap: 0, distribution: LayoutDistribution.Start },
    );
    const reverse = calculateLayoutTracks(
      tracks,
      [
        { start: 0, span: 2, minimum: 50, natural: 80 },
        { start: 0, span: 2, minimum: 40, natural: 70 },
      ],
      { gap: 0, distribution: LayoutDistribution.Start },
    );

    expect(forward.minimumProfile).toEqual([25, 25]);
    expect(forward.naturalProfile).toEqual([25, 25]);
    expect(reverse).toEqual(forward);
  });

  it('在两个配置中均遵循最小最大下限和最大宽度语义', () => {
    const constraint = [{ start: 0, span: 1, minimum: 5, natural: 30 }];
    const minMinimum = calculateLayoutTracks(
      [{ kind: 'minmax', min: { kind: 'content', mode: 'minimum' }, max: { kind: 'fixed', value: 10 } }],
      [{ start: 0, span: 1, minimum: 30, natural: 40 }],
      { gap: 0, distribution: LayoutDistribution.Start },
    );
    const minNatural = calculateLayoutTracks(
      [{ kind: 'minmax', min: { kind: 'content', mode: 'natural' }, max: { kind: 'fixed', value: 10 } }],
      constraint,
      { gap: 0, distribution: LayoutDistribution.Start },
    );
    const maxMinimum = calculateLayoutTracks(
      [{ kind: 'minmax', min: { kind: 'fixed', value: 0 }, max: { kind: 'content', mode: 'minimum' } }],
      constraint,
      { gap: 0, distribution: LayoutDistribution.Start },
    );
    const maxNatural = calculateLayoutTracks(
      [{ kind: 'minmax', min: { kind: 'fixed', value: 0 }, max: { kind: 'content', mode: 'natural' } }],
      constraint,
      { gap: 0, distribution: LayoutDistribution.Start },
    );

    expect(minMinimum.minimumProfile).toEqual([30]);
    expect(minMinimum.naturalProfile).toEqual([30]);
    expect(minMinimum.sizes).toEqual([30]);
    expect(minNatural.minimumProfile).toEqual([30]);
    expect(minNatural.naturalProfile).toEqual([30]);
    expect(maxMinimum.minimumProfile).toEqual([5]);
    expect(maxMinimum.naturalProfile).toEqual([5]);
    expect(maxNatural.minimumProfile).toEqual([5]);
    expect(maxNatural.naturalProfile).toEqual([30]);
  });

  it('选择内在最小最大最大值的最小或自然贡献目标', () => {
    const maximumMinimum = calculateLayoutTracks(
      [
        { kind: 'minmax', min: { kind: 'fixed', value: 0 }, max: { kind: 'content', mode: 'minimum' } },
        { kind: 'content', mode: 'natural' },
      ],
      [
        { start: 0, span: 1, minimum: 5, natural: 30 },
        { start: 0, span: 2, minimum: 5, natural: 100 },
      ],
      { gap: 0, distribution: LayoutDistribution.Start },
    );
    const maximumNatural = calculateLayoutTracks(
      [
        { kind: 'minmax', min: { kind: 'fixed', value: 0 }, max: { kind: 'content', mode: 'natural' } },
        { kind: 'content', mode: 'natural' },
      ],
      [
        { start: 0, span: 1, minimum: 5, natural: 30 },
        { start: 0, span: 2, minimum: 5, natural: 100 },
      ],
      { gap: 0, distribution: LayoutDistribution.Start },
    );

    expect(maximumMinimum.minimumProfile).toEqual([5, 0]);
    expect(maximumMinimum.naturalProfile).toEqual([5, 95]);
    expect(maximumNatural.minimumProfile).toEqual([5, 0]);
    expect(maximumNatural.naturalProfile).toEqual([65, 35]);
  });

  it('不增加固定范围并保持调用者输入不可变', () => {
    const tracks = Object.freeze([
      Object.freeze({ kind: 'fixed' as const, value: 10 }),
      Object.freeze({ kind: 'fixed' as const, value: 20 }),
    ]);
    const constraints = Object.freeze([Object.freeze({ start: 0, span: 2, minimum: 100, natural: 200 })]);
    const beforeTracks = structuredClone(tracks);
    const beforeConstraints = structuredClone(constraints);

    const result = calculateLayoutTracks(tracks, constraints, {
      gap: 5,
      availableSize: 25,
      distribution: LayoutDistribution.Start,
    });

    expect(result.minimumProfile).toEqual([10, 20]);
    expect(result.naturalProfile).toEqual([10, 20]);
    expect(result.sizes).toEqual([10, 20]);
    expect(tracks).toEqual(beforeTracks);
    expect(constraints).toEqual(beforeConstraints);
  });

  it('冻结超大分数基数并仅拉伸非固定轨道', () => {
    const fractions = calculateLayoutTracks(
      [
        { kind: 'fraction', factor: 1 },
        { kind: 'fraction', factor: 3 },
      ],
      [{ start: 0, span: 1, minimum: 40, natural: 40 }],
      { gap: 0, availableSize: 100, distribution: LayoutDistribution.Start },
    );
    const stretched = calculateLayoutTracks(
      [
        { kind: 'fixed', value: 20 },
        { kind: 'content', mode: 'natural' },
      ],
      [{ start: 1, span: 1, minimum: 10, natural: 30 }],
      { gap: 0, availableSize: 100, distribution: LayoutDistribution.Stretch },
    );

    expect(fractions.sizes).toEqual([40, 60]);
    expect(stretched.sizes).toEqual([20, 80]);
  });

  it('保持负溢出显式并计算确定性内容偏移', () => {
    const overflow = calculateLayoutTracks(
      [
        { kind: 'fixed', value: 40 },
        { kind: 'fixed', value: 40 },
      ],
      [],
      { gap: 10, availableSize: 50, distribution: LayoutDistribution.Center },
    );
    const spaced = calculateLayoutTracks(
      [
        { kind: 'fixed', value: 20 },
        { kind: 'fixed', value: 20 },
      ],
      [],
      { gap: 10, availableSize: 100, distribution: LayoutDistribution.SpaceBetween },
    );

    expect(overflow).toMatchObject({ sizes: [40, 40], leading: -20, between: 10 });
    expect(spaced).toMatchObject({ sizes: [20, 20], leading: 0, between: 60 });
  });
});
