import type { IRChild, LayoutProposal } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, LayoutAxisProposalKind } from '@retikz/core';
import { LayoutAlignment, trackLayoutDefinition } from '@retikz/layout';
import { describe, expect, it } from 'vitest';
import { literal, number, string } from 'zod';

import { createLegend, legendDefinition } from '../../src/presentation/legend/composite';
import { LegendContentKind, LegendDirection } from '../../src/presentation/legend/constants';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';
import { compileWithLayoutHarnessArtifacts } from '../helpers/layout-harness';
import { groupsOf } from '../helpers/scene-primitives';
import { fullScopeProps } from '../helpers/scope-props';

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
  const { observed, output } = compileWithLayoutHarnessArtifacts(
    child,
    { composites: [legendDefinition, leafDefinition], padding: 0 },
    { proposal },
  );
  const envelope = output.artifacts.at(0);
  if (envelope === undefined) throw new Error('Expected Legend ramp artifact');

  return { observed, output, artifact: envelope.value };
};

describe('Legend 连续色带（ramp）编译契约', () => {
  it('将根 Scope 属性与匿名分配裁剪 Scope 分离', () => {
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

    expect(root).toMatchObject({ id: 'ramp-root', meta: { source: 'scope-props-test' } });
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
  ] as const)('contentAlign=%s 时标题与色带主体各自对齐', (contentAlign, titleX, bodyX) => {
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
    [LayoutAlignment.Start, 0, 0],
    [LayoutAlignment.Center, 30, -10],
    [LayoutAlignment.End, 60, -20],
  ] as const)('contentAlign=%s 时对齐无标题色带，且不钳位过宽色带', (contentAlign, narrowX, wideX) => {
    const narrow = compileRamp(
      createLegend({
        contentAlign,
        size: { x: { kind: 'fixed', value: 100 } },
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('s', 40, 10),
          ticks: [],
        },
      }),
    ).artifact;
    if (narrow.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(narrow.bodyBounds.x).toBe(narrowX);
    expect(narrow.sample.slotBounds.x).toBe(narrowX);

    const wide = compileRamp(
      createLegend({
        contentAlign,
        size: { x: { kind: 'fixed', value: 100 } },
        overflow: 'clip',
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('s', 120, 10),
          ticks: [],
        },
      }),
    ).artifact;
    if (wide.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(wide.sample.slotBounds.x).toBe(wideX);
    expect(wide.container.allocationBounds.width).toBe(100);
  });

  it('水平与垂直色带均按端点标签悬垂归一化原点并保持 sampleGap 物理方向', () => {
    const horizontal = compileRamp(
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
    expect(horizontal.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 120, height: 19 });
    if (horizontal.artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(horizontal.artifact.sample.slotBounds).toEqual({ x: 10, y: 0, width: 100, height: 10 });
    expect(horizontal.artifact.ticks.map(tick => tick.anchor)).toEqual([
      { x: 10, y: 10 },
      { x: 110, y: 10 },
    ]);
    expect(horizontal.artifact.ticks[0]?.label?.slotBounds).toEqual({ x: 0, y: 15, width: 20, height: 4 });
    expect(horizontal.artifact.ticks[1]?.label?.slotBounds).toEqual({ x: 100, y: 15, width: 20, height: 4 });

    const vertical = compileRamp(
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
    expect(vertical.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 35, height: 120 });
    if (vertical.artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(vertical.artifact.sample.slotBounds).toEqual({ x: 0, y: 10, width: 10, height: 100 });
    expect(vertical.artifact.ticks.map(tick => tick.anchor)).toEqual([
      { x: 10, y: 10 },
      { x: 10, y: 110 },
    ]);
    expect(vertical.artifact.ticks[0]?.label?.slotBounds).toEqual({ x: 15, y: 0, width: 20, height: 20 });
    expect(vertical.artifact.ticks[1]?.label?.slotBounds).toEqual({ x: 15, y: 100, width: 20, height: 20 });
  });

  it('按顺序保留密集刻度不避让，空刻度不产生多余 sampleGap', () => {
    const dense = compileRamp(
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
    ).artifact;
    if (dense.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(dense.ticks.map(tick => tick.anchor.x)).toEqual([50, 51]);
    expect(dense.ticks[0]?.label?.slotBounds.x).toBe(35);
    expect(dense.ticks[1]?.label?.slotBounds.x).toBe(36);

    const emptyTicks = compileRamp(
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
    expect(emptyTicks.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 40, height: 12 });
    if (emptyTicks.artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(emptyTicks.artifact.ticks).toEqual([]);
  });

  it('拒绝零主轴样本，零主体预算下保留非零样本，最终分配悬垂不移动锚点', () => {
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
          content: { kind: LegendContentKind.Ramp, sample: leaf('zero-height', 10, 0), ticks: [] },
        }),
      ),
    ).toThrow(/standard\.legend.*main-axis|main-axis.*standard\.legend/i);

    const tight = compileRamp(
      createLegend({
        title: leaf('title', 20, 10),
        titleGap: 8,
        size: { x: { kind: 'content' }, y: { kind: 'fixed', value: 10 } },
        content: { kind: LegendContentKind.Ramp, sample: leaf('sample', 10, 30), ticks: [] },
      }),
    ).artifact;
    if (tight.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(tight.sample.slotBounds).toEqual({ x: 0, y: 18, width: 10, height: 30 });
    expect(tight.container.allocationBounds.height).toBe(10);

    const overhang = compileRamp(
      createLegend({
        content: {
          kind: LegendContentKind.Ramp,
          direction: LegendDirection.Horizontal,
          sample: leaf('sample', 100, 10, { exactAllocationWidth: 200 }),
          ticks: [{ key: 'middle', offset: 0.5, label: leaf('middle', 20, 4) }],
        },
      }),
    );
    expect(overhang.observed.allocationBounds.width).toBe(100);
    if (overhang.artifact.kind !== 'ramp') throw new Error('Expected ramp artifact');
    expect(overhang.artifact.ticks[0]?.anchor.x).toBe(50);
    expect(overhang.artifact.sample.allocationBounds.width).toBe(200);
    expect(overhang.artifact.bodyBounds.width).toBe(200);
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
      const scene = { type: 'scene' as const, version: 1 as const, children: [legend] };
      const options = { composites: [legendDefinition, trackLayoutDefinition, leafDefinition], padding: 0 };

      const disabled = compileTestResult(scene, options);
      const enabled = compileTestResultWithArtifacts(scene, options);

      expect(disabled.artifacts).toBeUndefined();
      expect(enabled.artifacts.some(entry => entry.type === 'legend')).toBe(true);
      expect(disabled.scene).toEqual(enabled.scene);
    }
  });
});
