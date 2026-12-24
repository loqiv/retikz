import type { IRChild, LayoutProposal, ScenePrimitive, TranslateTransform } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, LayoutAxisProposalKind } from '@retikz/core';
import { LayoutAlignment } from '@retikz/layout';
import { describe, expect, it } from 'vitest';
import { literal, number, string } from 'zod';

import { createLegend, legendDefinition } from '../../src/presentation/legend/composite';
import { LegendContentKind, LegendDirection } from '../../src/presentation/legend/constants';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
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

const translationOf = (primitives: ReadonlyArray<ScenePrimitive>, id: string): Readonly<{ x: number; y: number }> => {
  const visit = (
    children: ReadonlyArray<ScenePrimitive>,
    x: number,
    y: number,
  ): Readonly<{ x: number; y: number }> | undefined => {
    for (const primitive of children) {
      if (primitive.type !== 'group') continue;

      const translations = (primitive.transforms ?? []).filter(
        (transform): transform is TranslateTransform => transform.kind === 'translate',
      );
      const nextX = x + translations.reduce((sum, transform) => sum + transform.x, 0);
      const nextY = y + translations.reduce((sum, transform) => sum + transform.y, 0);
      if (primitive.id === id) return { x: nextX, y: nextY };

      const nested = visit(primitive.children, nextX, nextY);
      if (nested !== undefined) return nested;
    }

    return undefined;
  };

  const result = visit(primitives, 0, 0);
  if (result === undefined) throw new Error(`Expected Scene group '${id}'`);

  return result;
};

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
  return compileWithLayoutHarness(child, { composites: [legendDefinition, leafDefinition], padding: 0 }, { proposal });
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
    const { output } = compileRamp(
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

    expect(translationOf(output.scene.primitives, 'title').x).toBe(titleX);
    expect(translationOf(output.scene.primitives, 'sample').x).toBe(bodyX + 10);
    expect(translationOf(output.scene.primitives, 'low').x).toBe(bodyX);
    expect(translationOf(output.scene.primitives, 'high').x).toBe(bodyX + 100);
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
    );
    expect(translationOf(narrow.output.scene.primitives, 's').x).toBe(narrowX);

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
    );
    expect(translationOf(wide.output.scene.primitives, 's').x).toBe(wideX);
    expect(wide.observed.allocationBounds.width).toBe(100);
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
    expect(translationOf(horizontal.output.scene.primitives, 'sample')).toEqual({ x: 10, y: 0 });
    expect(translationOf(horizontal.output.scene.primitives, 'low')).toEqual({ x: 0, y: 15 });
    expect(translationOf(horizontal.output.scene.primitives, 'high')).toEqual({ x: 100, y: 15 });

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
    expect(translationOf(vertical.output.scene.primitives, 'sample')).toEqual({ x: 0, y: 10 });
    expect(translationOf(vertical.output.scene.primitives, 'top')).toEqual({ x: 15, y: 0 });
    expect(translationOf(vertical.output.scene.primitives, 'bottom')).toEqual({ x: 15, y: 100 });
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
    );
    expect(translationOf(dense.output.scene.primitives, 'a').x).toBe(35);
    expect(translationOf(dense.output.scene.primitives, 'b').x).toBe(36);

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
  });

  it('拒绝零主轴样本，零主体预算下保留非零样本，最终分配悬垂不移动标签位置', () => {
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
    );
    expect(translationOf(tight.output.scene.primitives, 'sample')).toEqual({ x: 0, y: 18 });
    expect(tight.observed.allocationBounds.height).toBe(10);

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
    expect(translationOf(overhang.output.scene.primitives, 'middle').x).toBe(40);
  });

  it('纯文本 title 与 tick label 简写与显式无框零边距文本 Node 编译结果等价，且不产出 LegendArtifact', () => {
    const textNode = (text: string): IRChild => ({
      type: 'node',
      position: [0, 0],
      text,
      style: { fill: 'none', stroke: 'none' },
      layout: { padding: 0, margin: 0 },
    });
    const rampSample: IRChild = {
      type: 'path',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [80, 0] },
        { type: 'step', kind: 'line', to: [80, 10] },
        { type: 'step', kind: 'line', to: [0, 10] },
        { type: 'step', kind: 'cycle' },
      ],
    };
    const options = { composites: [legendDefinition], padding: 0 };

    const shorthand = compileTestResultWithArtifacts(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            title: 'Scale',
            content: {
              kind: LegendContentKind.Ramp,
              sample: rampSample,
              ticks: [
                { offset: 0, label: '0' },
                { offset: 1, label: '100' },
              ],
            },
          }),
        ],
      },
      options,
    );
    const explicit = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createLegend({
            title: textNode('Scale'),
            content: {
              kind: LegendContentKind.Ramp,
              sample: rampSample,
              ticks: [
                { offset: 0, label: textNode('0') },
                { offset: 1, label: textNode('100') },
              ],
            },
          }),
        ],
      },
      options,
    );

    expect(shorthand.artifacts).toEqual([]);
    expect(shorthand.scene).toEqual(explicit.scene);
  });
});
