import type { CompositeLayout, CompositeLayoutResult, LayoutChildHandle } from '@retikz/core';
import type { GroupPrimitive, IRChild, LayoutProposal, ScenePrimitive } from '@retikz/core';
import { ChildSchema, CompositeBaseSchema, defineComposite, LayoutAxisProposalKind } from '@retikz/core';
import { LayoutAlignment, trackLayoutDefinition } from '@retikz/layout';
import { describe, expect, it } from 'vitest';
import { literal, number, string } from 'zod';

import { createLegend, legendDefinition } from '../../src/presentation/legend/composite';
import { LegendContentKind, LegendDirection } from '../../src/presentation/legend/constants';
import { fullScopeProps } from '../composites/presentation/scope-props';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';

const LeafSchema = CompositeBaseSchema.extend({
  namespace: literal('legend-ramp-test'),
  type: literal('leaf'),
  id: string(),
  width: number().nonnegative(),
  height: number().nonnegative(),
  exactAllocationWidth: number().nonnegative().optional(),
  exactAllocationHeight: number().nonnegative().optional(),
});

const leaf = (
  id: string,
  width: number,
  height: number,
  options: Partial<{ exactAllocationWidth: number; exactAllocationHeight: number }> = {},
): IRChild => ({ namespace: 'legend-ramp-test', type: 'leaf', id, width, height, ...options });

const compileRamp = (child: IRChild, proposal?: LayoutProposal) => {
  let observed:
    | (Pick<CompositeLayout<undefined>, 'allocationBounds' | 'alignmentGuides'> & {
        slotSize: { width: number; height: number };
      })
    | undefined;
  const leafDefinition = defineComposite({
    namespace: 'legend-ramp-test',
    type: 'leaf',
    schema: LeafSchema,
    prepare: node => node,
    layout: (node, context) => {
      const geometry = {
        allocationBounds: {
          x: 0,
          y: 0,
          width:
            context.proposal.x.kind === LayoutAxisProposalKind.Exact && node.exactAllocationWidth !== undefined
              ? node.exactAllocationWidth
              : node.width,
          height:
            context.proposal.y.kind === LayoutAxisProposalKind.Exact && node.exactAllocationHeight !== undefined
              ? node.exactAllocationHeight
              : node.height,
        },
      };
      if (context.kind === 'contribution') {
        const { axis } = context;
        const { width, height } = geometry.allocationBounds;
        return {
          kind: 'contribution',
          contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
        };
      }
      return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
    },
    compose: (node, _, context) => ({ children: [context.createScope({ id: node.id }, [])] }),
  });
  const harness = defineComposite({
    namespace: 'legend-ramp-test',
    type: 'harness',
    schema: CompositeBaseSchema.extend({
      namespace: literal('legend-ramp-test'),
      type: literal('harness'),
      child: ChildSchema,
    }),
    prepare: (_, ctx) => ctx.getOrCreateChild('subject', () => ctx.selectSourceChild(['child'])),
    layout: (handle, _, ctx): CompositeLayoutResult<LayoutChildHandle> => {
      const probe = ctx.tryLayoutChild(
        handle,
        proposal ?? {
          x: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
          y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
        },
      );
      if (probe.kind === 'failed') return ctx.raise(probe.failure);
      const selected = probe.result;
      const allocationBounds = ctx.getAllocationBounds(selected);
      observed = {
        allocationBounds,
        slotSize: ctx.getSlotSize(selected),
        alignmentGuides: ctx.getAlignmentGuides(selected),
      };
      return {
        kind: 'layout',
        layout: { allocationBounds, placements: [{ layout: selected }], outputInput: selected },
      };
    },
    compose: (_, { outputInput }: CompositeLayout<LayoutChildHandle>, ctx) => ({
      children: [ctx.placeChild(outputInput)],
    }),
  });
  const output = compileTestResultWithArtifacts(
    {
      type: 'scene',
      version: 1,
      children: [{ namespace: 'legend-ramp-test', type: 'harness', child }],
    },
    { composites: [legendDefinition, leafDefinition, harness], padding: 0 },
  );
  if (observed === undefined) throw new Error('Expected Legend ramp probe to resolve');

  const envelope = output.artifacts.at(0);
  if (envelope === undefined) throw new Error('Expected Legend ramp artifact');

  return { observed, output, artifact: envelope.value };
};

const groupsOf = (primitives: ReadonlyArray<ScenePrimitive>): Array<GroupPrimitive> =>
  primitives.flatMap(primitive => (primitive.type === 'group' ? [primitive, ...groupsOf(primitive.children)] : []));

describe('Legend 斜坡编译契约', () => {
  it('将斜坡编写的 Scope props 与分配和回放范围分开', () => {
    const { output } = compileRamp(
      createLegend({
        ...fullScopeProps,
        id: 'ramp-root',
        overflow: 'clip',
        size: { x: { kind: 'fixed', value: 100 }, y: { kind: 'fixed', value: 30 } },
        content: {
          kind: LegendContentKind.Ramp,
          sample: leaf('sample', 80, 10),
          ticks: [{ key: 'middle', offset: 0.5, label: leaf('label', 20, 8) }],
        },
      }),
    );

    const root = groupsOf(output.scene.primitives).find(group => group.id === 'ramp-root');

    expect(root).toBeDefined();

    if (root === undefined) throw new Error('Expected authored Legend root Scope');

    expect(root).toMatchObject({
      id: 'ramp-root',
      meta: { source: 'scope-props-test' },
    });
    expect(root.transforms).toEqual(expect.arrayContaining([{ kind: 'translate', x: 4, y: 5 }]));
    expect(root.clipRef).toBeDefined();

    const allocation = root.children.find(child => child.type === 'group' && child.id === undefined);

    expect(allocation).toMatchObject({ type: 'group', clipRef: expect.any(String) });
    expect(allocation).not.toHaveProperty('meta');
    expect(groupsOf(output.scene.primitives).filter(group => group.clipRef !== undefined)).toHaveLength(2);
  });

  it.each([
    [LayoutAlignment.Start, 0, 0],
    [LayoutAlignment.Center, 70, 20],
    [LayoutAlignment.End, 140, 40],
  ] as const)('独立对齐标题和完整的斜坡结构，contentAlign=%s', (contentAlign, titleX, bodyX) => {
    const { artifact } = compileRamp(
      createLegend({
        title: leaf('title', 20, 10),
        contentAlign,
        size: { x: { kind: 'fixed', value: 160 } },
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 100, 10),
          sampleGap: 5,
          ticks: [
            { key: 'low', offset: 0, label: leaf('low', 20, 4) },
            { key: 'high', offset: 1, label: leaf('high', 20, 4) },
          ],
        },
      }),
    );
    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.title?.slotBounds.x).toBe(titleX);
    expect(artifact.bodyBounds.x).toBe(bodyX);
    expect(artifact.sample.slotBounds.x).toBe(bodyX + 10);
    expect(artifact.ticks.map(tick => tick.anchor.x)).toEqual([bodyX + 10, bodyX + 110]);
    expect(artifact.ticks[0]?.label?.slotBounds.x).toBe(bodyX);
  });

  it.each([
    [LayoutAlignment.Start, 0],
    [LayoutAlignment.Center, 30],
    [LayoutAlignment.End, 60],
  ] as const)('对齐 contentAlign=%s 的仅斜坡主体', (contentAlign, bodyX) => {
    const { artifact } = compileRamp(
      createLegend({
        contentAlign,
        size: { x: { kind: 'fixed', value: 100 } },
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 40, 10),
          ticks: [],
        },
      }),
    );
    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.bodyBounds.x).toBe(bodyX);
    expect(artifact.sample.slotBounds.x).toBe(bodyX);
  });

  it.each([
    [LayoutAlignment.Start, 0],
    [LayoutAlignment.Center, -10],
    [LayoutAlignment.End, -20],
  ] as const)('对于 contentAlign=%s，不钳位过宽斜坡', (contentAlign, bodyX) => {
    const { artifact } = compileRamp(
      createLegend({
        contentAlign,
        size: { x: { kind: 'fixed', value: 100 } },
        overflow: 'clip',
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 120, 10),
          ticks: [],
        },
      }),
    );
    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.sample.slotBounds.x).toBe(bodyX);
    expect(artifact.container.allocationBounds.width).toBe(100);
  });

  it('标准化水平端点标签悬垂以及样本槽和锚点', () => {
    const { observed, artifact } = compileRamp(
      createLegend({
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 100, 10),
          sampleGap: 5,
          ticks: [
            { key: 'low', offset: 0, label: leaf('low', 20, 4) },
            { key: 'high', offset: 1, label: leaf('high', 20, 4) },
          ],
        },
      }),
    );

    expect(observed.allocationBounds).toEqual({ x: 0, y: 0, width: 120, height: 19 });
    expect(artifact.kind).toBe('ramp');

    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.sample.slotBounds).toEqual({ x: 10, y: 0, width: 100, height: 10 });
    expect(artifact.ticks.map(tick => tick.anchor)).toEqual([
      { x: 10, y: 10 },
      { x: 110, y: 10 },
    ]);
    expect(artifact.ticks[0]?.label?.slotBounds).toEqual({ x: 0, y: 15, width: 20, height: 4 });
    expect(artifact.ticks[1]?.label?.slotBounds).toEqual({ x: 100, y: 15, width: 20, height: 4 });
  });

  it('标准化垂直端点标签悬垂并将 sampleGap 保留在物理 x 上', () => {
    const { observed, artifact } = compileRamp(
      createLegend({
        content: {
          kind: LegendContentKind.Ramp,
          sample: leaf('sample', 10, 100),
          sampleGap: 5,
          ticks: [
            { key: 'top', offset: 0, label: leaf('top', 20, 20) },
            { key: 'bottom', offset: 1, label: leaf('bottom', 20, 20) },
          ],
        },
      }),
    );

    expect(observed.allocationBounds).toEqual({ x: 0, y: 0, width: 35, height: 120 });

    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.sample.slotBounds).toEqual({ x: 0, y: 10, width: 10, height: 100 });
    expect(artifact.ticks.map(tick => tick.anchor)).toEqual([
      { x: 10, y: 10 },
      { x: 10, y: 110 },
    ]);
    expect(artifact.ticks[0]?.label?.slotBounds).toEqual({ x: 15, y: 0, width: 20, height: 20 });
    expect(artifact.ticks[1]?.label?.slotBounds).toEqual({ x: 15, y: 100, width: 20, height: 20 });
  });

  it('按顺序保持密集编写的刻度，而不避免碰撞', () => {
    const { artifact } = compileRamp(
      createLegend({
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 100, 10),
          ticks: [
            { key: 'a', offset: 0.5, label: leaf('a', 30, 10) },
            { key: 'b', offset: 0.51, label: leaf('b', 30, 10) },
          ],
        },
      }),
    );

    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.ticks.map(tick => tick.key)).toEqual(['a', 'b']);
    expect(artifact.ticks.map(tick => tick.anchor.x)).toEqual([50, 51]);
    expect(artifact.ticks[0]?.label?.slotBounds.x).toBe(35);
    expect(artifact.ticks[1]?.label?.slotBounds.x).toBe(36);
  });

  it('将空刻度保留为仅样本非空主体，而不应用 sampleGap', () => {
    const { observed, artifact } = compileRamp(
      createLegend({
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 40, 12),
          sampleGap: 100,
          ticks: [],
        },
      }),
    );

    expect(observed.allocationBounds).toEqual({ x: 0, y: 0, width: 40, height: 12 });

    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.bodyBounds).toEqual({ x: 0, y: 0, width: 40, height: 12 });
    expect(artifact.sample.slotBounds).toEqual({ x: 0, y: 0, width: 40, height: 12 });
    expect(artifact.ticks).toEqual([]);
  });

  it('拒绝零样本主轴，但在零主体预算下保留非零样本', () => {
    expect(() =>
      compileRamp(
        createLegend({
          content: {
            kind: LegendContentKind.Ramp,
            direction: LegendDirection.Horizontal,
            sample: leaf('zero-width', 0, 10),
            ticks: [],
          },
        }),
      ),
    ).toThrow(/standard\.legend.*main-axis|main-axis.*standard\.legend/i);
    expect(() =>
      compileRamp(
        createLegend({
          content: {
            kind: LegendContentKind.Ramp,
            sample: leaf('zero-height', 10, 0),
            ticks: [],
          },
        }),
      ),
    ).toThrow(/standard\.legend.*main-axis|main-axis.*standard\.legend/i);

    const { artifact } = compileRamp(
      createLegend({
        title: leaf('title', 20, 10),
        titleGap: 8,
        size: { x: { kind: 'content' }, y: { kind: 'fixed', value: 10 } },
        content: { kind: LegendContentKind.Ramp, sample: leaf('sample', 10, 30), ticks: [] },
      }),
    );
    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.sample.slotBounds).toEqual({ x: 0, y: 18, width: 10, height: 30 });
    expect(artifact.container.allocationBounds.height).toBe(10);
  });

  it('不移动锚点或扩展容器大小以实现最终分配悬垂', () => {
    const { observed, artifact } = compileRamp(
      createLegend({
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 100, 10, { exactAllocationWidth: 200 }),
          ticks: [{ key: 'middle', offset: 0.5, label: leaf('middle', 20, 4) }],
        },
      }),
    );

    expect(observed.allocationBounds.width).toBe(100);

    if (artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');

    expect(artifact.ticks[0]?.anchor.x).toBe(50);
    expect(artifact.sample.slotBounds.width).toBe(100);
    expect(artifact.sample.allocationBounds.width).toBe(200);
    expect(artifact.bodyBounds.width).toBe(200);
  });

  it('关闭 shouldCaptureArtifacts 时 items 与 ramp 图例均省略 artifact 且渲染场景一致', () => {
    const leafDefinition = defineComposite({
      namespace: 'legend-ramp-test',
      type: 'leaf',
      schema: LeafSchema,
      prepare: node => node,
      layout: (node, context) => {
        const geometry = { allocationBounds: { x: 0, y: 0, width: node.width, height: node.height } };
        if (context.kind === 'contribution') {
          const { axis } = context;
          const { width, height } = geometry.allocationBounds;
          return {
            kind: 'contribution',
            contribution: axis === 'x' ? { axis, width } : axis === 'y' ? { axis, height } : { axis, width, height },
          };
        }
        return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
      },
      compose: node => ({ children: [{ type: 'node', id: node.id, position: [0, 0], shape: 'rectangle' }] }),
    });
    const observedArtifacts: Array<unknown> = [];
    const wrappedLegend = {
      ...legendDefinition,
      compose: (...args: Parameters<typeof legendDefinition.compose>) => {
        const result = legendDefinition.compose(...args);
        if (!('kind' in result)) observedArtifacts.push(result.artifact);
        return result;
      },
    };
    const cases = [
      createLegend({
        title: leaf('title', 40, 10),
        content: {
          kind: LegendContentKind.Items,
          items: [
            { key: 'a', sample: leaf('s-a', 12, 8), label: leaf('l-a', 24, 10) },
            { key: 'b', sample: leaf('s-b', 12, 8) },
          ],
        },
      }),
      createLegend({
        title: leaf('title', 40, 10),
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 80, 10),
          ticks: [
            { key: 'min', offset: 0, label: leaf('t0', 12, 8) },
            { key: 'max', offset: 1, label: leaf('t1', 12, 8) },
          ],
        },
      }),
    ];

    for (const legend of cases) {
      observedArtifacts.length = 0;
      const scene = { type: 'scene' as const, version: 1 as const, children: [legend] };
      const options = { composites: [wrappedLegend, trackLayoutDefinition, leafDefinition], padding: 0 };

      const disabled = compileTestResult(scene, options);
      const enabled = compileTestResultWithArtifacts(scene, options);

      expect(disabled.artifacts).toBeUndefined();
      expect(observedArtifacts[0]).toBeUndefined();
      expect(observedArtifacts[1]).toBeDefined();
      expect(disabled.scene).toEqual(enabled.scene);
    }
  });
});
