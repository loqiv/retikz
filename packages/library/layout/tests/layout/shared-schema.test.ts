import { Anchor, CenterAnchor, ChildSchema, LayoutAxisProposalKind, LayoutIntrinsicMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type {
  IRLayoutAxisSize,
  IRLayoutContainerBox,
  IRLayoutItemBase,
  IRLayoutSelfPoint,
  IRLayoutSize,
} from '../../src';
import {
  LayoutAlignment,
  LayoutAlignmentSchema,
  LayoutAxisSizeKind,
  LayoutAxisSizeSchema,
  LayoutContainerBoxSchema,
  LayoutDistribution,
  LayoutAlignmentWithBaseline,
  LayoutAlignmentWithBaselineSchema,
  LayoutDistributionSchema,
  LayoutItemBaseSchema,
  LayoutItemKind,
  LayoutOverflow,
  LayoutSelfPointKind,
  LayoutSelfPointSchema,
  LayoutSizeSchema,
} from '../../src';
import { resolveLayoutContainerBox } from '../../src/_layout/resolve';

describe('共享布局 schema', () => {
  it('描述公共容器和项目对象契约', () => {
    expect(LayoutContainerBoxSchema.description).toBe('Shared Box contract for Layout containers.');
    expect(LayoutItemBaseSchema.description).toBe('Shared JSON-safe child item contract for Layouts.');
  });

  it('仅在解析或解析作者输入时才具体化 Box 默认值', () => {
    const input = {} satisfies IRLayoutContainerBox;

    expect(LayoutContainerBoxSchema.parse(input)).toEqual({
      size: { x: { kind: 'content' }, y: { kind: 'content' } },
      padding: 0,
      overflow: 'visible',
    });
    expect(resolveLayoutContainerBox(input)).toEqual({
      size: {
        x: { kind: 'content' },
        y: { kind: 'content' },
      },
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      overflow: 'visible',
    });
  });

  it('将内容、固定和填充保持为严格的区分轴策略', () => {
    const inputs = [
      { kind: LayoutAxisSizeKind.Content, min: 10, max: 20 },
      { kind: LayoutAxisSizeKind.Fixed, value: 12 },
      { kind: LayoutAxisSizeKind.Fill, min: 4 },
    ] satisfies Array<IRLayoutAxisSize>;

    expect(inputs.map(input => LayoutAxisSizeSchema.parse(input))).toEqual(inputs);
    expect(LayoutAxisSizeSchema.safeParse({ kind: 'fixed' }).success).toBe(false);
    expect(LayoutAxisSizeSchema.safeParse({ kind: 'fixed', value: 1, max: 2 }).success).toBe(false);
    expect(LayoutAxisSizeSchema.safeParse({ kind: 'content', min: 2, max: 1 }).success).toBe(false);
    expect(LayoutAxisSizeSchema.safeParse({ kind: 'fill', min: -1 }).success).toBe(false);
    expect(LayoutAxisSizeSchema.safeParse({ kind: 'content', max: Number.POSITIVE_INFINITY }).success).toBe(false);
  });

  it('解析部分物理尺寸和间距，而不丢失显式零', () => {
    const sizeInput = { x: { kind: 'fixed', value: 0 } } satisfies IRLayoutSize;

    expect(LayoutSizeSchema.parse(sizeInput)).toEqual({
      x: { kind: 'fixed', value: 0 },
      y: { kind: 'content' },
    });
    expect(resolveLayoutContainerBox({ size: sizeInput }).size).toEqual({
      x: { kind: 'fixed', value: 0 },
      y: { kind: 'content' },
    });
    expect(
      LayoutContainerBoxSchema.parse({
        padding: { default: 1, x: 2, left: 0 },
        overflow: LayoutOverflow.Clip,
      }),
    ).toMatchObject({ padding: { default: 1, x: 2, left: 0 }, overflow: 'clip' });
    expect(resolveLayoutContainerBox({ padding: { top: 10 } }).padding).toEqual({
      top: 10,
      right: 0,
      bottom: 0,
      left: 0,
    });
  });

  it('接受任何 JSON 安全的 Core 子项，并严格保持容器本地项身份', () => {
    const input = {
      kind: LayoutItemKind.Flex,
      key: 'legend-label',
      margin: { right: 8 },
      child: { type: 'node', position: [0, 0], text: 'Revenue' },
    } satisfies IRLayoutItemBase;
    const parsed = LayoutItemBaseSchema.parse(input);

    expect(parsed).toEqual(input);
    expect(ChildSchema.safeParse(input.child).success).toBe(true);
    expect(LayoutItemBaseSchema.safeParse({ ...input, key: '' }).success).toBe(false);
    expect(LayoutItemBaseSchema.safeParse({ ...input, key: '   ' }).success).toBe(false);
    expect(LayoutItemBaseSchema.safeParse({ ...input, unknown: true }).success).toBe(false);
  });

  it('对齐与分布共用基础取值，但不接受对方的扩展取值', () => {
    for (const value of Object.values(LayoutAlignment)) {
      expect(LayoutAlignmentSchema.parse(value)).toBe(value);
      expect(LayoutAlignmentWithBaselineSchema.parse(value)).toBe(value);
      expect(LayoutDistributionSchema.parse(value)).toBe(value);
    }

    for (const baseline of [LayoutAlignmentWithBaseline.FirstBaseline, LayoutAlignmentWithBaseline.LastBaseline]) {
      expect(LayoutAlignmentWithBaselineSchema.parse(baseline)).toBe(baseline);
      expect(LayoutAlignmentSchema.safeParse(baseline).success).toBe(false);
      expect(LayoutDistributionSchema.safeParse(baseline).success).toBe(false);
    }

    for (const space of [
      LayoutDistribution.SpaceBetween,
      LayoutDistribution.SpaceAround,
      LayoutDistribution.SpaceEvenly,
    ]) {
      expect(LayoutDistributionSchema.parse(space)).toBe(space);
      expect(LayoutAlignmentSchema.safeParse(space).success).toBe(false);
      expect(LayoutAlignmentWithBaselineSchema.safeParse(space).success).toBe(false);
    }
  });

  it('使用 Core 提案词汇，而不引入并行布局协议', () => {
    const proposals = [
      { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Minimum },
      { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
      { kind: LayoutAxisProposalKind.Range, min: 0, max: 10 },
      { kind: LayoutAxisProposalKind.Exact, value: 10 },
    ] as const;

    expect(proposals.map(proposal => proposal.kind)).toEqual(['intrinsic', 'intrinsic', 'range', 'exact']);
  });

  it('校验槽位自身支点的命名锚点、归一化比例与局部坐标三类形态', () => {
    const validAnchors = [...Object.values(CenterAnchor), ...Object.values(Anchor)] satisfies Array<IRLayoutSelfPoint>;
    for (const anchor of validAnchors) {
      expect(LayoutSelfPointSchema.parse(anchor)).toBe(anchor);
    }

    const validObjects = [
      { kind: LayoutSelfPointKind.Fraction, x: 0, y: 0 },
      { kind: LayoutSelfPointKind.Fraction, x: 0.5, y: 1 },
      { kind: LayoutSelfPointKind.Position, x: 0, y: 0 },
      { kind: LayoutSelfPointKind.Position, x: -12, y: 48.5 },
    ] satisfies Array<IRLayoutSelfPoint>;
    for (const point of validObjects) {
      expect(LayoutSelfPointSchema.parse(point)).toEqual(point);
    }

    for (const invalid of [
      'middle',
      '',
      { x: 0.5, y: 0.5 },
      { kind: 'anchor', value: 'center' },
      { kind: 'fraction', x: -0.1, y: 0.5 },
      { kind: 'fraction', x: 0.5, y: 1.1 },
      { kind: 'fraction', x: 0.5 },
      { kind: 'fraction', x: 0.5, y: 0.5, extra: true },
      { kind: 'position', x: Number.NaN, y: 0 },
      { kind: 'position', x: 0, y: Number.POSITIVE_INFINITY },
      { kind: 'position', x: 10 },
      { kind: 'position', x: 10, y: 20, extra: true },
    ]) {
      expect(LayoutSelfPointSchema.safeParse(invalid).success).toBe(false);
    }
  });
});
