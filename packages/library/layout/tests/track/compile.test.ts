import type { CompositeLayout, CompositeLayoutRequest, CompositeLayoutResult, LayoutChildHandle } from '@retikz/core';
import type { IRChild, LayoutProposal } from '@retikz/core';
import {
  BuiltinLayoutAlignmentGuideName,
  CompositeBaseSchema,
  LayoutAlignmentGuideDimension,
  LayoutAxisProposalKind,
  createCompositeInputBindings,
  defineComposite,
} from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { boolean, literal, number, string } from 'zod';

import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  LayoutAxisSizeKind,
  LayoutDistribution,
  LayoutItemKind,
  LayoutOverflow,
  TrackLayoutDirection,
  TrackLayoutTrackScope,
  TrackLayoutWrap,
  createLayoutGuides,
  createTrackLayout,
  layoutGuides,
  trackLayoutDefinition,
} from '../../src';
import { compileTestResult, compileTestResultWithArtifacts, compileTestSnapshot } from '../helpers/compilation';

const LeafSchema = CompositeBaseSchema.extend({
  namespace: literal('track-test'),
  type: literal('leaf'),
  id: string(),
  width: number().nonnegative(),
  height: number().nonnegative(),
  minWidth: number().nonnegative().optional(),
  wrapThreshold: number().nonnegative().optional(),
  wrappedHeight: number().nonnegative().optional(),
  firstBaseline: number().optional(),
  lastBaseline: number().optional(),
  failProbe: boolean().default(false),
});

type ProbeRecord = Readonly<{ id: string; proposal: LayoutProposal }>;

const createLeafDefinition = (logs: Array<ProbeRecord>) =>
  defineComposite({
    namespace: 'track-test',
    type: 'leaf',
    schema: LeafSchema,
    prepare: node => node,
    layout: (node, context) => {
      logs.push({ id: node.id, proposal: context.proposal });
      if (node.failProbe) throw new Error(`Probe failed for '${node.id}'`);

      const proposalX = context.proposal.x;
      const width =
        proposalX.kind === LayoutAxisProposalKind.Exact
          ? proposalX.value
          : proposalX.kind === LayoutAxisProposalKind.Range
            ? Math.min(node.width, proposalX.max ?? node.width)
            : proposalX.mode === 'minimum'
              ? (node.minWidth ?? node.width)
              : node.width;

      const isWrapped =
        proposalX.kind !== LayoutAxisProposalKind.Intrinsic &&
        node.wrapThreshold !== undefined &&
        width <= node.wrapThreshold;
      const height =
        context.proposal.y.kind === LayoutAxisProposalKind.Exact
          ? context.proposal.y.value
          : isWrapped && node.wrappedHeight !== undefined
            ? node.wrappedHeight
            : node.height;

      const geometry = {
        allocationBounds: { x: 0, y: 0, width, height },
        alignmentGuides: [
          ...(node.firstBaseline === undefined
            ? []
            : [
                {
                  name: BuiltinLayoutAlignmentGuideName.FirstBaseline,
                  dimension: LayoutAlignmentGuideDimension.Y,
                  position: node.firstBaseline,
                } as const,
              ]),
          ...(node.lastBaseline === undefined
            ? []
            : [
                {
                  name: BuiltinLayoutAlignmentGuideName.LastBaseline,
                  dimension: LayoutAlignmentGuideDimension.Y,
                  position: node.lastBaseline,
                } as const,
              ]),
        ],
      };
      if (context.kind === 'contribution') {
        const { axis } = context;
        const size = geometry.allocationBounds;
        return {
          kind: 'contribution',
          contribution:
            axis === 'x'
              ? { axis, width: size.width }
              : axis === 'y'
                ? { axis, height: size.height }
                : { axis, width: size.width, height: size.height },
        };
      }
      return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
    },
    compose: (node, _, context) => ({ children: [context.createScope({ id: node.id }, [])] }),
  });

const leafChild = (id: string, width: number, height: number, extra: Record<string, unknown> = {}): IRChild => ({
  namespace: 'track-test',
  type: 'leaf',
  id,
  width,
  height,
  ...extra,
});

const compileTrack = (
  node: ReturnType<typeof createTrackLayout>,
  options: {
    parentProposal?: LayoutProposal;
    runtimeInputs?: ReadonlyArray<Readonly<{ path: ReadonlyArray<string | number>; input: unknown }>>;
    logs?: Array<ProbeRecord>;
  } = {},
) => {
  const logs = options.logs ?? [];
  const leafDef = createLeafDefinition(logs);
  const hostDef =
    options.parentProposal === undefined
      ? undefined
      : defineComposite({
          namespace: 'track-test',
          type: 'host',
          schema: CompositeBaseSchema.extend({
            namespace: literal('track-test'),
            type: literal('host'),
          }),
          prepare: (_, ctx) => ctx.getOrCreateChild('subject', () => node),
          layout: (handle, _, ctx): CompositeLayoutResult<LayoutChildHandle> => {
            const probe = ctx.tryLayoutChild(handle, options.parentProposal!);
            if (probe.kind === 'failed') return ctx.raise(probe.failure);
            const selected = probe.result;
            const allocationBounds = ctx.getAllocationBounds(selected);
            return {
              kind: 'layout',
              layout: { allocationBounds, placements: [{ layout: selected }], outputInput: selected },
            };
          },
          compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
            children: [ctx.placeChild(outputInput)],
          }),
        });

  const children: Array<IRChild> = hostDef === undefined ? [node] : [{ namespace: 'track-test', type: 'host' }];
  const scene = { type: 'scene' as const, version: 1 as const, children };
  const result = compileTestResultWithArtifacts(scene, {
    composites: hostDef === undefined ? [trackLayoutDefinition, leafDef] : [trackLayoutDefinition, leafDef, hostDef],
    ...(options.runtimeInputs === undefined
      ? {}
      : { compositeInputs: createCompositeInputBindings(scene, options.runtimeInputs) }),
  });
  const entry = result.artifacts.at(0);
  if (entry === undefined) throw new Error('Expected TrackLayout artifact');
  return { result, artifact: entry.value, logs };
};

it.each([4, 8, 16])('真实同构链 %i 层逐实例复用同提案同轴测量且只求一次正式布局', depth => {
  let child: IRChild = { type: 'node', position: [0, 0], text: 'v0' };
  for (let level = 0; level < depth; level++)
    child = createTrackLayout({
      direction: TrackLayoutDirection.Vertical,
      tracks: [{ kind: 'content', mode: 'natural' }],
      children: [{ kind: 'track', slots: [child] }],
    });

  const measurements = new Map<object, Array<CompositeLayoutRequest>>();
  let selected = 0;
  const observed: typeof trackLayoutDefinition = {
    ...trackLayoutDefinition,
    layout: (structure, request, context) => {
      if (request.kind === 'contribution') {
        const previous = measurements.get(structure) ?? [];
        expect(previous).not.toContainEqual(request);
        previous.push(request);
        measurements.set(structure, previous);
      } else selected += 1;
      return trackLayoutDefinition.layout(structure, request, context);
    },
  };
  const result = compileTestResult(
    { type: 'scene', version: 1, children: [child] },
    {
      composites: [observed],
      measureText: (text, font) => ({ width: (text.length * font.size) / 2, height: font.size }),
    },
  );
  expect(measurements.size).toBe(depth - 1);
  expect(selected).toBe(depth);
  expect(JSON.stringify(result.scene.primitives)).toContain('v0');
});

describe('TrackLayout 编译与几何行为契约', () => {
  it('水平 per-line 模式下各条目按自身槽宽独立排布，并在条目高度内按 alignItems 对齐', () => {
    const { artifact } = compileTrack(
      createTrackLayout({
        direction: TrackLayoutDirection.Horizontal,
        wrap: TrackLayoutWrap.NoWrap,
        trackScope: TrackLayoutTrackScope.PerLine,
        tracks: [
          { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch },
          { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
        ],
        gap: { row: 0, column: 4 },
        slotGap: 2,
        alignItems: LayoutAlignment.Center,
        children: [
          { kind: 'track', key: 'item-0', slots: [leafChild('child-0-0', 10, 20), leafChild('child-0-1', 5, 10)] },
          { kind: 'track', key: 'item-1', slots: [leafChild('child-1-0', 30, 12), leafChild('child-1-1', 10, 8)] },
        ],
      }),
    );

    expect(artifact.container.allocationBounds).toEqual({ x: 0, y: 0, width: 63, height: 20 });
    expect(artifact.items[0]?.slots.map(slot => slot?.slotBounds)).toEqual([
      { x: 0, y: 0, width: 10, height: 20 },
      { x: 12, y: 5, width: 5, height: 10 },
    ]);
    // 第二条的次槽从 21 + 30 + 2 = 53 开始，不被第一条样本宽影响
    expect(artifact.items[1]?.slots.map(slot => slot?.slotBounds)).toEqual([
      { x: 21, y: 0, width: 30, height: 12 },
      { x: 53, y: 2, width: 10, height: 8 },
    ]);
  });

  it('垂直每列共享轨道宽度并在有限主轴预算下正确折列', () => {
    const { artifact } = compileTrack(
      createTrackLayout({
        direction: TrackLayoutDirection.Vertical,
        wrap: TrackLayoutWrap.Wrap,
        trackScope: TrackLayoutTrackScope.PerLine,
        tracks: [
          { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch },
          { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
        ],
        size: { y: { kind: 'fixed', value: 10 } },
        gap: { row: 2, column: 6 },
        slotGap: 1,
        alignItems: LayoutAlignment.Start,
        children: [
          { kind: 'track', key: 'item-0', slots: [leafChild('child-0-0', 8, 20)] },
          { kind: 'track', key: 'item-1', slots: [leafChild('child-1-0', 4, 4)] },
        ],
      }),
    );

    expect(artifact.lines.map(line => line.itemKeys)).toEqual([['item-0'], ['item-1']]);
    // 无次槽时不追加 slotGap，列 0 宽 8 + gap 6 = 14
    expect(artifact.items[1]?.slots[0]?.slotBounds.x).toBe(14);
  });

  it('全员缺失后续槽时不产生多余 slotGap', () => {
    const { artifact } = compileTrack(
      createTrackLayout({
        direction: TrackLayoutDirection.Horizontal,
        wrap: TrackLayoutWrap.NoWrap,
        trackScope: TrackLayoutTrackScope.PerLine,
        tracks: [{ size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Stretch }],
        gap: { row: 0, column: 8 },
        slotGap: 100,
        alignItems: LayoutAlignment.End,
        children: [{ kind: 'track', key: 'item-0', slots: [leafChild('child-0-0', 10, 6)] }],
      }),
    );

    expect(artifact.container.allocationBounds).toEqual({ x: 0, y: 0, width: 10, height: 6 });
    expect(artifact.items[0]?.slots.map(slot => slot?.slotBounds)).toEqual([{ x: 0, y: 0, width: 10, height: 6 }]);
  });

  it.each([TrackLayoutDirection.Horizontal, TrackLayoutDirection.Vertical])(
    '无条目时 %s 保留显式轨道并按整组靠右',
    direction => {
      const { artifact, logs } = compileTrack(
        createTrackLayout({
          direction,
          size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 50 } },
          tracks: [
            { kind: 'fixed', value: 10 },
            { kind: 'fixed', value: 20 },
            { kind: 'content', mode: 'natural' },
          ],
          justifyContent: LayoutDistribution.End,
          slotGap: 5,
        }),
      );
      expect(logs).toEqual([]);
      expect(artifact.lines).toEqual([
        {
          itemKeys: [],
          bounds: { x: 15, y: 0, width: 35, height: 0 },
          tracks: [
            { start: 15, size: 10 },
            { start: 30, size: 20 },
          ],
        },
      ]);
    },
  );

  it('省略 tracks 时默认槽 0 按最宽自然内容对齐，其余槽按 1fr 均分剩余宽', () => {
    const { artifact } = compileTrack(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 300 }, y: { kind: LayoutAxisSizeKind.Content } },
        slotGap: 10,
        gap: 6,
        children: [
          {
            kind: LayoutItemKind.Track,
            slots: [leafChild('a0', 40, 20), leafChild('a1', 20, 20), leafChild('a2', 20, 20)],
          },
          {
            kind: LayoutItemKind.Track,
            slots: [leafChild('b0', 80, 20), leafChild('b1', 20, 20), leafChild('b2', 20, 20)],
          },
        ],
      }),
    );

    expect(artifact).toBeDefined();
    expect(artifact.lines[0]?.tracks).toEqual([
      { start: 0, size: 80 },
      { start: 90, size: 100 },
      { start: 200, size: 100 },
    ]);
    // 槽 0 默认 start 对齐保留自身自然宽；槽 1/2 默认 stretch 占满 100
    expect(artifact.items[0]?.slots[0]?.slotBounds).toEqual({ x: 0, y: 0, width: 40, height: 20 });
    expect(artifact.items[0]?.slots[1]?.slotBounds).toEqual({ x: 90, y: 0, width: 100, height: 20 });
    expect(artifact.items[0]?.slots[2]?.slotBounds).toEqual({ x: 200, y: 0, width: 100, height: 20 });
    expect(artifact.items[1]?.slots[0]?.slotBounds).toEqual({ x: 0, y: 26, width: 80, height: 20 });
  });

  it('触发比例下限冻结、minmax 内容下限优先于固定上限，并保留超出条目槽数的显式空轨道', () => {
    // ① 比例下限冻结：300 - fixed(60) = 240，1fr:2fr 初始 80:160，槽 1 下限 120 > 80 冻结为 120，槽 2 得余量 120
    const frozen = compileTrack(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 300 }, y: { kind: LayoutAxisSizeKind.Content } },
        tracks: [
          { kind: 'fixed', value: 60 },
          { kind: 'minmax', min: { kind: 'content', mode: 'natural' }, max: { kind: 'fraction', factor: 1 } },
          { kind: 'fraction', factor: 2 },
        ],
        children: [
          {
            kind: LayoutItemKind.Track,
            slots: [leafChild('f0', 20, 10), leafChild('f1', 120, 10), leafChild('f2', 10, 10)],
          },
        ],
      }),
    ).artifact;
    expect(frozen.lines[0]?.tracks).toEqual([
      { start: 0, size: 60 },
      { start: 60, size: 120 },
      { start: 180, size: 120 },
    ]);

    // ② minmax(content(natural), fixed(10)) 自然下限 30 与 minmax(content(minimum), fixed(10)) 最小下限 30 均下限优先于固定上限 10，且保留第 4 条显式空轨道
    const minWins = compileTrack(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 260 }, y: { kind: LayoutAxisSizeKind.Content } },
        tracks: [
          { kind: 'minmax', min: { kind: 'content', mode: 'natural' }, max: { kind: 'fixed', value: 10 } },
          { kind: 'minmax', min: { kind: 'content', mode: 'minimum' }, max: { kind: 'fixed', value: 10 } },
          { kind: 'fraction', factor: 1 },
          { kind: 'fixed', value: 25 },
        ],
        children: [
          {
            kind: LayoutItemKind.Track,
            slots: [leafChild('m0', 30, 10), leafChild('m1', 40, 10, { minWidth: 30 }), leafChild('m2', 10, 10)],
          },
        ],
      }),
    ).artifact;
    expect(minWins.lines[0]?.tracks).toEqual([
      { start: 0, size: 30 },
      { start: 30, size: 30 },
      { start: 60, size: 175 },
      { start: 235, size: 25 },
    ]);
  });

  it('区分无界 content 退化与带有限父提案 Range 的 content 预算', () => {
    const base = createTrackLayout({
      tracks: [
        { kind: 'content', mode: 'natural' },
        { kind: 'fraction', factor: 1 },
      ],
      children: [{ kind: LayoutItemKind.Track, slots: [leafChild('c0', 40, 10), leafChild('c1', 50, 10)] }],
    });

    const unbounded = compileTrack(base).artifact;
    expect(unbounded.container.allocationBounds.width).toBe(90);
    expect(unbounded.lines[0]?.tracks).toEqual([
      { start: 0, size: 40 },
      { start: 40, size: 50 },
    ]);

    // Exact(200) 时容器获得精确宽 200，槽 1 按 1fr 吸收剩余 160
    const exactHost = compileTrack(base, {
      parentProposal: {
        x: { kind: LayoutAxisProposalKind.Exact, value: 200 },
        y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
      },
    }).artifact;
    expect(exactHost.container.allocationBounds.width).toBe(200);
    expect(exactHost.lines[0]?.tracks).toEqual([
      { start: 0, size: 40 },
      { start: 40, size: 160 },
    ]);

    // Range(max=200) 且自然内容超限时，content 容器被上界约束到 200 并以有限预算把槽 1 冻结在 160
    const rangeBounded = compileTrack(
      createTrackLayout({
        tracks: [
          { kind: 'content', mode: 'natural' },
          { kind: 'fraction', factor: 1 },
        ],
        children: [
          { kind: LayoutItemKind.Track, slots: [leafChild('r0', 40, 10), leafChild('r1', 260, 10, { minWidth: 30 })] },
        ],
      }),
      {
        parentProposal: {
          x: { kind: LayoutAxisProposalKind.Range, min: 0, max: 200 },
          y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
        },
      },
    ).artifact;
    expect(rangeBounded.container.allocationBounds.width).toBe(200);
    expect(rangeBounded.lines[0]?.tracks).toEqual([
      { start: 0, size: 40 },
      { start: 40, size: 160 },
    ]);
  });

  it.each([
    [TrackLayoutWrap.NoWrap, 28],
    [TrackLayoutWrap.Wrap, 15],
  ] as const)('纵向 %s 的最小高度计入条目外边距，仅在不能折列时计入行距', (wrap, expectedHeight) => {
    const { artifact } = compileTrack(
      createTrackLayout({
        direction: TrackLayoutDirection.Vertical,
        wrap,
        gap: 3,
        children: [
          { kind: LayoutItemKind.Track, slots: [leafChild('top', 10, 10)] },
          { kind: LayoutItemKind.Track, slots: [leafChild('bottom', 10, 12)], margin: { top: 1, bottom: 2 } },
        ],
      }),
      {
        parentProposal: {
          x: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
          y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'minimum' },
        },
      },
    );
    expect(artifact.container.allocationBounds.height).toBe(expectedHeight);
  });

  it('垂直折列下支持多列比例分配与宽度敏感子项重测增高，且保持原列分组不回退，并区分 uniform 与 per-line', () => {
    const makeNode = (trackScope: TrackLayoutTrackScope) =>
      createTrackLayout({
        size: {
          x: { kind: LayoutAxisSizeKind.Fixed, value: 260 },
          y: { kind: LayoutAxisSizeKind.Fixed, value: 50 },
        },
        direction: TrackLayoutDirection.Vertical,
        wrap: TrackLayoutWrap.Wrap,
        trackScope,
        gap: { row: 10, column: 20 },
        slotGap: 10,
        children: [
          {
            kind: LayoutItemKind.Track,
            slots: [
              leafChild('i0-0', 40, 20),
              leafChild('i0-1', 120, 20, { minWidth: 30, wrapThreshold: 70, wrappedHeight: 45 }),
            ],
          },
          { kind: LayoutItemKind.Track, slots: [leafChild('i1-0', 20, 20), leafChild('i1-1', 30, 20)] },
          { kind: LayoutItemKind.Track, slots: [leafChild('i2-0', 60, 20), leafChild('i2-1', 30, 20)] },
        ],
      });

    const uniform = compileTrack(makeNode(TrackLayoutTrackScope.Uniform)).artifact;
    // 初测高 20+10+20=50 -> 列 0 收 [0,1]，列 1 收 [2]；重测项 0 增高至 45 后仍保持 [0,1] 在列 0 不回退
    expect(uniform.lines.map(line => line.itemKeys)).toEqual([['item:0', 'item:1'], ['item:2']]);
    // uniform: 两列槽 0 均为 60，余量 260 - 20(colGap) - 60*2 - 10*2(slotGap) = 100 -> 两列槽 1 各 50
    expect(uniform.lines[0]?.tracks).toEqual([
      { start: 0, size: 60 },
      { start: 70, size: 50 },
    ]);
    expect(uniform.lines[1]?.tracks).toEqual([
      { start: 140, size: 60 },
      { start: 210, size: 50 },
    ]);
    // 项 0 槽 1 被约束在 50 <= 70，触发折行高度 45；列 0 实际高 45 + 10 + 20 = 75 溢出容器高度 50
    expect(uniform.items[0]?.itemBounds.height).toBe(45);
    expect(uniform.items[1]?.itemBounds.y).toBe(55);
    expect(uniform.lines[0]?.bounds.height).toBe(75);

    const perLine = compileTrack(makeNode(TrackLayoutTrackScope.PerLine)).artifact;
    expect(perLine.lines.map(line => line.itemKeys)).toEqual([['item:0', 'item:1'], ['item:2']]);
    // per-line: 列 0 槽 0 仅 40，列 1 槽 0 为 60；余量 260 - 20 - 40 - 60 - 20 = 120 -> 两列槽 1 各 60
    expect(perLine.lines[0]?.tracks).toEqual([
      { start: 0, size: 40 },
      { start: 50, size: 60 },
    ]);
    expect(perLine.lines[1]?.tracks).toEqual([
      { start: 130, size: 60 },
      { start: 200, size: 60 },
    ]);
  });

  it('横向有限宽度恰好容纳两项，第三项整体折行并保留行距', () => {
    const { artifact } = compileTrack(
      createTrackLayout({
        direction: 'horizontal',
        wrap: 'wrap',
        size: { x: { kind: 'fixed', value: 42 } },
        tracks: [{ kind: 'fixed', value: 20 }],
        gap: { column: 2, row: 5 },
        children: ['a', 'b', 'c'].map(key => ({ kind: 'track', key, slots: [leafChild(key, 20, 10)] })),
      }),
    );
    expect(artifact.lines.map(line => line.itemKeys)).toEqual([['a', 'b'], ['c']]);
    expect(artifact.items.map(({ itemBounds: { x, y } }) => [x, y])).toEqual([
      [0, 0],
      [22, 0],
      [0, 15],
    ]);
  });

  it('横向不折行时区分 uniform 与 per-line，且条目 margin 仅包在 itemBounds 外侧', () => {
    const makeHorizontal = (trackScope: TrackLayoutTrackScope) =>
      createTrackLayout({
        direction: TrackLayoutDirection.Horizontal,
        wrap: TrackLayoutWrap.NoWrap,
        trackScope,
        tracks: [
          { kind: 'content', mode: 'natural' },
          { kind: 'content', mode: 'natural' },
        ],
        slotGap: 10,
        gap: { row: 0, column: 8 },
        children: [
          {
            kind: LayoutItemKind.Track,
            margin: { left: 4, right: 6, top: 2, bottom: 3 },
            slots: [leafChild('h0-0', 20, 10), leafChild('h0-1', 30, 10)],
          },
          {
            kind: LayoutItemKind.Track,
            slots: [leafChild('h1-0', 50, 10), leafChild('h1-1', 30, 10)],
          },
        ],
      });

    const uniform = compileTrack(makeHorizontal(TrackLayoutTrackScope.Uniform)).artifact;
    // 项 0 槽 0 轨宽为全局最宽 50（不含 margin），margin.left=4 使 itemBounds.x=4，marginBounds.x=0
    expect(uniform.items[0]?.itemBounds).toEqual({ x: 4, y: 2, width: 90, height: 10 });
    expect(uniform.items[0]?.marginBounds).toEqual({ x: 0, y: 0, width: 100, height: 15 });
    expect(uniform.items[0]?.slots[1]?.slotBounds.x).toBe(64);

    const perLine = compileTrack(makeHorizontal(TrackLayoutTrackScope.PerLine)).artifact;
    // per-line 下项 0 槽 0 保持自身 20，次槽起点 4 + 20 + 10 = 34；项 1 次槽起点 (100 - 30) + 8 + 50 + 10 = 138
    expect(perLine.items[0]?.itemBounds).toEqual({ x: 4, y: 2, width: 60, height: 10 });
    expect(perLine.items[0]?.slots[1]?.slotBounds.x).toBe(34);
    expect(perLine.items[1]?.slots[1]?.slotBounds.x).toBe(138);

    // 横向混合槽数 [A] 与 [B, C] 配合 [fixed(10), content(natural)]：项 0 仅保留 1 条有效轨，不抢占项 1 的首轨
    const mixedHorizontal = compileTrack(
      createTrackLayout({
        direction: TrackLayoutDirection.Horizontal,
        wrap: TrackLayoutWrap.NoWrap,
        tracks: [
          { kind: 'fixed', value: 10 },
          { kind: 'content', mode: 'natural' },
        ],
        slotGap: 6,
        gap: { row: 0, column: 8 },
        children: [
          { kind: LayoutItemKind.Track, slots: [leafChild('mh-a', 8, 10)] },
          { kind: LayoutItemKind.Track, slots: [leafChild('mh-b', 9, 10), leafChild('mh-c', 25, 10)] },
        ],
      }),
    ).artifact;
    expect(mixedHorizontal.items[0]?.itemBounds).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    expect(mixedHorizontal.items[1]?.itemBounds).toEqual({ x: 18, y: 0, width: 41, height: 10 });
    expect(mixedHorizontal.items[1]?.slots[0]?.slotBounds.x).toBe(18);
    expect(mixedHorizontal.items[1]?.slots[1]?.slotBounds.x).toBe(34);
    expect(mixedHorizontal.lines[0]?.tracks).toEqual([
      { start: 0, size: 10 },
      { start: 18, size: 10 },
      { start: 34, size: 25 },
    ]);
  });

  it('横向末端分布按带小数外边距的整行宽度定位，超出预算时保留负起点', () => {
    const { artifact } = compileTrack(
      createTrackLayout({
        direction: TrackLayoutDirection.Horizontal,
        justifyContent: LayoutDistribution.End,
        size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 50 } },
        tracks: [{ kind: 'fixed', value: 45.25 }],
        gap: 4.5,
        children: [
          {
            kind: LayoutItemKind.Track,
            margin: { left: 1.25, right: 3.75, top: 1, bottom: 2 },
            slots: [leafChild('a', 10, 7)],
          },
          { kind: LayoutItemKind.Track, slots: [leafChild('b', 10, 8)] },
        ],
      }),
    );

    expect(artifact.lines[0]?.bounds).toEqual({ x: -50, y: 0, width: 100, height: 10 });
    expect(artifact.lines[0]?.tracks).toEqual([
      { start: -48.75, size: 45.25 },
      { start: 4.75, size: 45.25 },
    ]);
    expect(artifact.items[1]?.itemBounds.x).toBe(4.75);
  });

  it('中间 null 空槽保位且不触发 probe，单槽 justify 覆写、首末基线缺基线统一回退 start 且 spacing 不合并空轨间距', () => {
    const logs: Array<ProbeRecord> = [];
    const { artifact } = compileTrack(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 200 }, y: { kind: LayoutAxisSizeKind.Content } },
        tracks: [
          { size: { kind: 'fixed', value: 60 }, justify: LayoutAlignment.End },
          { size: { kind: 'fixed', value: 40 } },
          { size: { kind: 'fraction', factor: 1 }, justify: LayoutAlignment.Start },
        ],
        slotGap: 10,
        alignItems: LayoutAlignmentWithBaseline.FirstBaseline,
        children: [
          {
            kind: LayoutItemKind.Track,
            slots: [
              leafChild('b0', 20, 16, { firstBaseline: 12 }),
              null,
              { child: leafChild('b2', 30, 10), justify: LayoutAlignment.End },
            ],
          },
        ],
      }),
      { logs },
    );

    expect(artifact).toBeDefined();
    // 只有 2 个非空槽触发 probe，中间 null 槽保位；固定轨道槽 b0 跳过冗余固有探测，仅重测 1 次
    expect(new Set(logs.map(entry => entry.id))).toEqual(new Set(['b0', 'b2']));
    expect(logs.filter(entry => entry.id === 'b0')).toHaveLength(1);
    expect(artifact.items[0]?.slots[1]).toBeNull();
    // 槽 0 右对齐：60 - 20 = 40；槽 2 轨起 60 + 10 + 40 + 10 = 120，轨宽 80，单槽覆写 End → 120 + 80 - 30 = 170
    expect(artifact.items[0]?.slots[0]?.slotBounds).toEqual({ x: 40, y: 0, width: 20, height: 16 });
    // b2 缺基线统一回退 start (y=0)，不畸变行高
    expect(artifact.items[0]?.slots[2]?.slotBounds).toEqual({ x: 170, y: 0, width: 30, height: 10 });
    expect(artifact.items[0]?.itemBounds.height).toBe(16);
    // 间距基于有效轨道区间：产出两条独立 10 宽 fixed gap，不含槽内留白误记的 distributed
    expect(artifact.spacing).toEqual([
      { kind: 'gap', axis: 'x', bounds: { x: 60, y: 0, width: 10, height: 16 } },
      { kind: 'gap', axis: 'x', bounds: { x: 110, y: 0, width: 10, height: 16 } },
    ]);

    // 末基线混排：real lastBaseline 对齐到共同末基线，缺基线槽同样回退 start (y=0) 而非槽底
    const lastBaseline = compileTrack(
      createTrackLayout({
        tracks: [
          { kind: 'fixed', value: 40 },
          { kind: 'fixed', value: 40 },
          { kind: 'fixed', value: 40 },
        ],
        alignItems: LayoutAlignmentWithBaseline.LastBaseline,
        children: [
          {
            kind: LayoutItemKind.Track,
            slots: [
              leafChild('lb0', 20, 20, { lastBaseline: 16 }),
              leafChild('lb1', 20, 12, { lastBaseline: 8 }),
              leafChild('lb2', 20, 14),
            ],
          },
        ],
      }),
    ).artifact;
    expect(lastBaseline.items[0]?.slots[0]?.slotBounds.y).toBe(0);
    expect(lastBaseline.items[0]?.slots[1]?.slotBounds.y).toBe(8);
    expect(lastBaseline.items[0]?.slots[2]?.slotBounds.y).toBe(0);
    expect(lastBaseline.items[0]?.itemBounds.height).toBe(20);
  });

  it('支持 justifyContent/alignContent 分布、overflow clip 与 layoutGuides 图层投影且不改变主内容尺寸', () => {
    const baseNode = createTrackLayout({
      size: {
        x: { kind: LayoutAxisSizeKind.Fixed, value: 200 },
        y: { kind: LayoutAxisSizeKind.Fixed, value: 100 },
      },
      padding: 10,
      tracks: [
        { kind: 'fixed', value: 40 },
        { kind: 'fixed', value: 40 },
      ],
      slotGap: 10,
      justifyContent: LayoutDistribution.Center,
      alignContent: LayoutDistribution.End,
      overflow: LayoutOverflow.Clip,
      children: [{ kind: LayoutItemKind.Track, slots: [leafChild('g0', 20, 20), leafChild('g1', 30, 20)] }],
    });

    const plain = compileTrack(baseNode);
    // 内容区 [10, 10, 180, 80]；列宽 90 居中 → x = 10 + 45 = 55；行高 20 靠底 → y = 10 + 60 = 70
    expect(plain.artifact.lines[0]?.bounds).toEqual({ x: 55, y: 70, width: 90, height: 20 });
    expect(plain.artifact.container.allocationBounds).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    expect(plain.artifact.spacing.some(segment => segment.kind === 'distributed')).toBe(true);

    // SpaceBetween 与 SpaceEvenly 在多列/多行剩余空间下正确分布并产出 distributed 间距
    const distributed = compileTrack(
      createTrackLayout({
        size: {
          x: { kind: LayoutAxisSizeKind.Fixed, value: 220 },
          y: { kind: LayoutAxisSizeKind.Fixed, value: 120 },
        },
        direction: TrackLayoutDirection.Vertical,
        wrap: TrackLayoutWrap.Wrap,
        tracks: [{ kind: 'fixed', value: 60 }],
        justifyContent: LayoutDistribution.SpaceBetween,
        alignContent: LayoutDistribution.SpaceEvenly,
        children: [
          { kind: LayoutItemKind.Track, slots: [leafChild('d0', 40, 60)] },
          { kind: LayoutItemKind.Track, slots: [leafChild('d1', 40, 60)] },
          { kind: LayoutItemKind.Track, slots: [leafChild('d2', 40, 60)] },
        ],
      }),
    ).artifact;
    // 两列宽各 60，在 220 宽内 SpaceBetween → 列 0 在 x=0，列 1 在 x=160；列高 120 满高，单列高 60 SpaceEvenly 居中 y=30
    expect(distributed.lines[0]?.bounds.x).toBe(0);
    expect(distributed.lines[1]?.bounds.x).toBe(160);
    expect(distributed.lines[1]?.bounds.y).toBe(30);
    expect(distributed.items.map(item => item.sourceIndex)).toEqual([0, 1, 2]);
    expect(distributed.spacing.some(segment => segment.kind === 'distributed')).toBe(true);

    // 内容超固定容器时 visible 与 clip 保持相同 allocationBounds 且不丢弃条目，clip 真实产出 Scene 裁切
    const overflowBase = {
      size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 50 }, y: { kind: LayoutAxisSizeKind.Fixed, value: 20 } },
      tracks: [{ kind: 'fixed' as const, value: 100 }],
      children: [{ kind: LayoutItemKind.Track, slots: [leafChild('ov0', 100, 40)] }],
    };
    const visibleOverflow = compileTrack(createTrackLayout({ ...overflowBase, overflow: LayoutOverflow.Visible }));
    const clippedOverflow = compileTrack(createTrackLayout({ ...overflowBase, overflow: LayoutOverflow.Clip }));
    expect(clippedOverflow.artifact.container.allocationBounds).toEqual(
      visibleOverflow.artifact.container.allocationBounds,
    );
    expect(clippedOverflow.artifact.items).toEqual(visibleOverflow.artifact.items);
    expect(JSON.stringify(visibleOverflow.result.scene.primitives)).not.toContain('"clipRef"');
    expect(JSON.stringify(clippedOverflow.result.scene.primitives)).toContain('"clipRef"');
    expect(clippedOverflow.result.scene.resources.clips.some(resource => resource.path.commands.length > 0)).toBe(true);

    const withGuides = compileTrack(baseNode, {
      runtimeInputs: [{ path: ['children', 0], input: { guides: layoutGuides } }],
    });
    expect(withGuides.artifact).toEqual(plain.artifact);
    expect(JSON.stringify(withGuides.result.scene)).toContain('"paintOnly":true');
    expect(JSON.stringify(withGuides.result.scene).length).toBeGreaterThan(JSON.stringify(plain.result.scene).length);

    // 逐层断言辅助框 scope 内部产出的精确图层数量
    const layerChildren = (layer: 'tracks' | 'slots' | 'lines' | 'gap' | 'distributed') => {
      const rendered = createLayoutGuides({ defaultVisible: false, layers: { [layer]: true } })(plain.artifact, {
        color: '#ff0000',
      });
      expect(rendered).toHaveLength(1);
      const group = rendered[0];
      expect(group.type).toBe('scope');
      return group.type === 'scope' ? group.children : [];
    };
    expect(layerChildren('tracks')).toHaveLength(2);
    expect(layerChildren('slots')).toHaveLength(2);
    expect(layerChildren('lines')).toHaveLength(1);
    expect(layerChildren('gap')).toHaveLength(1);
    expect(layerChildren('distributed')).toHaveLength(3);
  });

  it('子项探测失败与 replay 阶段诊断均沿 Core 上下文准确上报', () => {
    expect(() =>
      compileTrack(
        createTrackLayout({
          children: [{ kind: LayoutItemKind.Track, slots: [leafChild('boom', 20, 10, { failProbe: true })] }],
        }),
      ),
    ).toThrow(/Probe failed for 'boom'/);

    // 两个槽位单独 probe 均成功，在 replay 提交到共享父作用域时触发 Core DUPLICATE_NODE_ID 诊断并向外传播
    const replayConflict = compileTestSnapshot(
      {
        type: 'scene',
        version: 1,
        children: [
          createTrackLayout({
            tracks: [
              { kind: 'fixed', value: 20 },
              { kind: 'fixed', value: 20 },
            ],
            children: [
              {
                kind: LayoutItemKind.Track,
                slots: [
                  { type: 'node', id: 'dup-replay', position: [0, 0] },
                  { type: 'node', id: 'dup-replay', position: [0, 0] },
                ],
              },
            ],
          }),
        ],
      },
      { composites: [trackLayoutDefinition] },
    );
    expect(replayConflict.diagnostics.some(d => d.code === 'DUPLICATE_NODE_ID')).toBe(true);
  });

  it('纵向折列测最小行高时沿横向保持自然宽度，不被文本按最窄断词折行抬高而误折列', () => {
    const wrapped = compileTrack(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Content }, y: { kind: LayoutAxisSizeKind.Fixed, value: 156 } },
        padding: 12,
        direction: TrackLayoutDirection.Vertical,
        wrap: TrackLayoutWrap.Wrap,
        trackScope: TrackLayoutTrackScope.PerLine,
        slotGap: 8,
        gap: { row: 8, column: 20 },
        tracks: [
          { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.Start },
          { size: { kind: 'content', mode: 'natural' }, justify: LayoutAlignment.End },
        ],
        children: [
          {
            kind: LayoutItemKind.Track,
            key: 'temp',
            slots: [
              { type: 'node', text: '温度' },
              { type: 'node', text: '23.4 °C' },
            ],
          },
          {
            kind: LayoutItemKind.Track,
            key: 'humidity',
            slots: [
              { type: 'node', text: '湿度' },
              { type: 'node', text: '58 %' },
            ],
          },
          {
            kind: LayoutItemKind.Track,
            key: 'wind',
            slots: [
              { type: 'node', text: '风速' },
              { type: 'node', text: '3.2 m/s' },
            ],
          },
          {
            kind: LayoutItemKind.Track,
            key: 'pressure',
            slots: [
              { type: 'node', text: '大气压强监测值' },
              { type: 'node', text: '101.3 kPa' },
            ],
          },
          {
            kind: LayoutItemKind.Track,
            key: 'pm25',
            slots: [
              { type: 'node', text: 'PM2.5' },
              { type: 'node', text: '18 μg/m³' },
            ],
          },
          {
            kind: LayoutItemKind.Track,
            key: 'uv',
            slots: [
              { type: 'node', text: '紫外线' },
              { type: 'node', text: '弱' },
            ],
          },
        ],
      }),
    ).artifact;

    // 6 条单行节点（每条约 35.2px）在 132px 内容高度内恰好每列 3 条折成 2 列，而非因最窄宽度按字折行拆成 4 列
    expect(wrapped.lines.map(line => line.itemKeys)).toEqual([
      ['temp', 'humidity', 'wind'],
      ['pressure', 'pm25', 'uv'],
    ]);
    // per-line 下第一列槽 0 宽度不受第二列长标签“大气压强监测值”撑宽
    expect(wrapped.lines[0].tracks[0].size).toBeLessThan(wrapped.lines[1].tracks[0].size);

    // 固定宽度轨道同样不得在测最小高度时向横向传 Intrinsic(Minimum)
    const fixedTrackWrapped = compileTrack(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Content }, y: { kind: LayoutAxisSizeKind.Fixed, value: 112 } },
        padding: 12,
        direction: TrackLayoutDirection.Vertical,
        wrap: TrackLayoutWrap.Wrap,
        gap: { row: 8, column: 16 },
        tracks: [{ kind: 'fixed', value: 140 }],
        children: [
          { kind: LayoutItemKind.Track, key: 'a', slots: [{ type: 'node', text: '大气压强监测值' }] },
          { kind: LayoutItemKind.Track, key: 'b', slots: [{ type: 'node', text: '温度监测值' }] },
          { kind: LayoutItemKind.Track, key: 'c', slots: [{ type: 'node', text: '湿度监测值' }] },
        ],
      }),
    ).artifact;
    expect(fixedTrackWrapped.lines.map(line => line.itemKeys)).toEqual([['a', 'b'], ['c']]);
  });
});
