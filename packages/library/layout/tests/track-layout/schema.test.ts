import type { IRChild } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { IRLayoutTrackBreadth, IRLayoutTrackSize, IRTrackLayout } from '../../src';
import {
  LAYOUT_MAX_TRACKS_PER_AXIS,
  LayoutAlignment,
  LayoutDistribution,
  LayoutItemBaseSchema,
  LayoutItemKind,
  LayoutItemSchema,
  LayoutOverflow,
  LayoutTrackBreadthSchema,
  LayoutTrackSizeSchema,
  TrackLayoutDirection,
  TrackLayoutItemSchema,
  TrackLayoutSchema,
  TrackLayoutTrackScope,
  TrackLayoutWrap,
  createTrackLayout,
} from '../../src';

const box = (id: string): IRChild => ({
  type: 'node',
  id,
  position: [0, 0],
});

describe('TrackLayout Schema 与共享轨道契约', () => {
  it('解析稀疏 TrackLayout 并补全全部默认值且支持 JSON 往返', () => {
    const raw = createTrackLayout({
      children: [{ kind: LayoutItemKind.Track, slots: [box('label'), box('input')] }],
    });

    // 工厂保留作者省略字段，不提前写入默认值
    expect('direction' in raw).toBe(false);
    expect('tracks' in raw).toBe(false);
    expect('trackScope' in raw).toBe(false);

    const parsed = TrackLayoutSchema.parse(JSON.parse(JSON.stringify(raw)));
    expect(parsed.direction).toBe(TrackLayoutDirection.Vertical);
    expect(parsed.wrap).toBe(TrackLayoutWrap.NoWrap);
    expect(parsed.trackScope).toBe(TrackLayoutTrackScope.Uniform);
    expect(parsed.tracks).toEqual([]);
    expect(parsed.slotGap).toBe(0);
    expect(parsed.gap).toBe(0);
    expect(parsed.alignItems).toBe(LayoutAlignment.Start);
    expect(parsed.justifyContent).toBe(LayoutDistribution.Start);
    expect(parsed.alignContent).toBe(LayoutDistribution.Start);
    expect(parsed.overflow).toBe(LayoutOverflow.Visible);
    expect(parsed.children).toHaveLength(1);
    expect(parsed.children[0].margin).toBe(0);
  });

  it('单子项 LayoutItemBaseSchema 拒绝 track 种类，LayoutItemSchema 接受多槽项', () => {
    expect(
      LayoutItemBaseSchema.safeParse({
        kind: LayoutItemKind.Track,
        child: box('a'),
      }).success,
    ).toBe(false);

    const trackItem = {
      kind: LayoutItemKind.Track,
      slots: [box('a'), null, { child: box('c'), justify: LayoutAlignment.End }],
    } as const;
    expect(TrackLayoutItemSchema.safeParse(trackItem).success).toBe(true);
    expect(LayoutItemSchema.safeParse(trackItem).success).toBe(true);
  });

  it('共享轨道尺寸原子契约校验合法与非法边界', () => {
    const breadth = { kind: 'content', mode: 'minimum' } satisfies IRLayoutTrackBreadth;
    const minmax = { kind: 'minmax', min: breadth, max: { kind: 'fraction', factor: 2 } } satisfies IRLayoutTrackSize;
    expect(LayoutTrackBreadthSchema.parse(breadth)).toEqual(breadth);
    expect(LayoutTrackSizeSchema.parse(minmax)).toEqual(minmax);

    expect(LayoutTrackBreadthSchema.safeParse({ kind: 'fixed', value: -1 }).success).toBe(false);
    expect(LayoutTrackBreadthSchema.safeParse({ kind: 'fraction', factor: 0 }).success).toBe(false);
    expect(LayoutTrackBreadthSchema.safeParse({ kind: 'fraction', factor: -2 }).success).toBe(false);
    expect(
      LayoutTrackSizeSchema.safeParse({
        kind: 'minmax',
        min: { kind: 'fraction', factor: 1 },
        max: { kind: 'fixed', value: 20 },
      }).success,
    ).toBe(false);
    expect(
      LayoutTrackSizeSchema.safeParse({
        kind: 'minmax',
        min: { kind: 'fixed', value: 30 },
        max: { kind: 'fixed', value: 10 },
      }).success,
    ).toBe(false);
  });

  it('拒绝空 slots、全 null 槽、重复显式 key、负间距、未知字段及超限轨道', () => {
    expect(TrackLayoutItemSchema.safeParse({ kind: LayoutItemKind.Track, slots: [] }).success).toBe(false);
    expect(
      TrackLayoutItemSchema.safeParse({ kind: LayoutItemKind.Track, slots: [null, { child: null }] }).success,
    ).toBe(false);

    const duplicateKeys: IRTrackLayout = {
      namespace: 'layout',
      type: 'trackLayout',
      children: [
        { kind: LayoutItemKind.Track, key: 'dup', slots: [box('a')] },
        { kind: LayoutItemKind.Track, key: 'dup', slots: [box('b')] },
      ],
    };
    expect(TrackLayoutSchema.safeParse(duplicateKeys).success).toBe(false);
    expect(TrackLayoutSchema.safeParse({ namespace: 'layout', type: 'trackLayout', slotGap: -1 }).success).toBe(false);
    expect(TrackLayoutSchema.safeParse({ namespace: 'layout', type: 'trackLayout', extra: 1 }).success).toBe(false);
    expect(
      TrackLayoutSchema.safeParse({
        namespace: 'layout',
        type: 'trackLayout',
        tracks: Array.from({ length: LAYOUT_MAX_TRACKS_PER_AXIS + 1 }, () => ({ kind: 'fixed', value: 1 })),
      }).success,
    ).toBe(false);
  });
});
