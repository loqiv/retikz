import type { IRChild, LayoutProposal } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, LayoutAxisProposalKind, naturalLayoutProposal } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { boolean, literal, number, string } from 'zod';

import type { IRSurface } from '../../src/presentation';
import { createSurface, surfaceDefinition } from '../../src/presentation';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
import { sceneNodeBounds } from '../helpers/scene-geometry';

type ProbeLog = Readonly<{ id: string; proposal: LayoutProposal }>;

const LeafSchema = CompositeBaseSchema.extend({
  namespace: literal('surface-test'),
  type: literal('leaf'),
  id: string(),
  width: number().nonnegative(),
  height: number().nonnegative(),
  originX: number().default(0),
  originY: number().default(0),
  reject: boolean().default(false),
});

const createLeafDefinition = (logs: Array<ProbeLog>) =>
  defineComposite({
    namespace: 'surface-test',
    type: 'leaf',
    schema: LeafSchema,
    prepare: node => node,
    layout: (node, { proposal }) => {
      logs.push({ id: node.id, proposal });
      if (node.reject) throw new Error(`Leaf '${node.id}' rejected its proposal`);

      return {
        kind: 'layout',
        layout: {
          outputInput: undefined,
          allocationBounds: {
            x: node.originX,
            y: node.originY,
            width: node.width,
            height: node.height,
          },
        },
      };
    },
    compose: (node, _, context) => ({
      children: [
        context.createScope({ id: node.id }, [
          {
            type: 'node',
            id: node.id,
            position: [node.originX + node.width / 2, node.originY + node.height / 2],
            layout: {
              width: node.width,
              minimumSize: { width: node.width, height: node.height },
              padding: 0,
              margin: 0,
            },
          },
        ]),
      ],
    }),
  });

const leaf = (overrides: Record<string, unknown> = {}): IRChild => ({
  namespace: 'surface-test',
  type: 'leaf',
  id: 'content',
  width: 20,
  height: 10,
  ...overrides,
});

const compileSurface = (
  child: IRChild,
  proposal: LayoutProposal = naturalLayoutProposal,
  padding: IRSurface['padding'] = 0,
  appearance: Pick<IRSurface, 'background' | 'border' | 'cornerRadius' | 'overflow'> = {},
) => {
  const logs: Array<ProbeLog> = [];
  const surface = createSurface({ child, padding, ...appearance });
  const { observed, output } = compileWithLayoutHarness(
    surface,
    { composites: [surfaceDefinition, createLeafDefinition(logs)], padding: 0 },
    { proposal, measureVisualBounds: true },
  );
  return { logs, observed, output };
};

describe('Surface 布局编译与贡献测量契约', () => {
  it('向内在槽添加填充并对齐非零子分配原点', () => {
    const result = compileSurface(leaf({ originX: -5, originY: 3 }), naturalLayoutProposal, {
      top: 2,
      right: 5,
      bottom: 4,
      left: 3,
    });

    expect(result.logs).toEqual([{ id: 'content', proposal: naturalLayoutProposal }]);
    expect(result.observed.slotSize).toEqual({ width: 28, height: 16 });
    expect(result.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 28, height: 16 });
    expect(sceneNodeBounds(result.output.scene, 'content')).toEqual({
      x: 3,
      y: 2,
      width: 20,
      height: 10,
    });
  });

  it('从范围提案中减去填充并将子最小值钳制为零', () => {
    const proposal: LayoutProposal = {
      x: { kind: LayoutAxisProposalKind.Range, min: 30, max: 40 },
      y: { kind: LayoutAxisProposalKind.Range, min: 4 },
    };
    const result = compileSurface(leaf(), proposal, { top: 3, right: 5, bottom: 3, left: 3 });

    expect(result.logs[0]?.proposal).toEqual({
      x: { kind: LayoutAxisProposalKind.Range, min: 22, max: 32 },
      y: { kind: LayoutAxisProposalKind.Range, min: 0 },
    });
    expect(result.observed.slotSize).toEqual({ width: 30, height: 16 });
  });

  it('从精确提案中减去填充，同时保留父级固定槽', () => {
    const proposal: LayoutProposal = {
      x: { kind: LayoutAxisProposalKind.Exact, value: 50 },
      y: { kind: LayoutAxisProposalKind.Exact, value: 30 },
    };
    const result = compileSurface(leaf(), proposal, { top: 3, right: 5, bottom: 3, left: 3 });

    expect(result.logs[0]?.proposal).toEqual({
      x: { kind: LayoutAxisProposalKind.Exact, value: 42 },
      y: { kind: LayoutAxisProposalKind.Exact, value: 24 },
    });
    expect(result.observed.slotSize).toEqual({ width: 50, height: 30 });
    expect(result.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 50, height: 30 });
  });

  it.each([
    {
      label: 'finite range',
      proposal: {
        x: { kind: LayoutAxisProposalKind.Range, min: 0, max: 7 },
        y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
      } satisfies LayoutProposal,
    },
    {
      label: 'exact',
      proposal: {
        x: { kind: LayoutAxisProposalKind.Exact, value: 7 },
        y: { kind: LayoutAxisProposalKind.Intrinsic, mode: 'natural' },
      } satisfies LayoutProposal,
    },
  ])('小于水平填充的 $label 提案在探测子级前即失败', ({ proposal }) => {
    const logs: Array<ProbeLog> = [];
    const surface = createSurface({ child: leaf(), padding: { left: 3, right: 5 } });

    expect(() =>
      compileWithLayoutHarness(surface, { composites: [surfaceDefinition, createLeafDefinition(logs)] }, { proposal }),
    ).toThrow(/surface.*x.*padding/i);
    expect(logs).toEqual([]);
  });

  it('传播子探测失败而不退回内在布局', () => {
    expect(() => compileSurface(leaf({ reject: true }))).toThrow(/Leaf 'content' rejected/);
  });

  it('保留边框分配框并将边框描边计入视觉溢出', () => {
    const result = compileSurface(leaf(), naturalLayoutProposal, 2, {
      border: { stroke: '#0f172a', strokeWidth: 6 },
    });

    expect(result.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 24, height: 14 });
    expect(result.observed.visualBounds).toEqual({ x: -30, y: -30, width: 84, height: 74 });
  });

  it('面板不向双轴请求透传单轴下限，极端内边距也不破坏自然尺寸查询', () => {
    const largeLeaf = defineComposite({
      namespace: 'measurement',
      type: 'large',
      schema: CompositeBaseSchema.extend({ namespace: literal('measurement'), type: literal('large') }),
      prepare: () => undefined,
      compose: () => ({ children: [] }),
      layout: (_, { proposal }) => {
        const y = proposal.y;
        if (y.kind === 'intrinsic' && y.mode === 'minimum')
          return { kind: 'contribution', contribution: { axis: 'y', height: Number.MAX_VALUE } };
        return { kind: 'contribution', contribution: { axis: 'y', height: 4 } };
      },
    });
    const host = defineComposite({
      namespace: 'measurement',
      type: 'parent',
      schema: CompositeBaseSchema.extend({ namespace: literal('measurement'), type: literal('parent') }),
      prepare: () => undefined,
      layout: (_node, _, ctx) => {
        const panel = (padding: number) =>
          createSurface({
            padding,
            child: { namespace: 'measurement', type: 'large' },
          });
        expect(
          ctx.tryMeasureChild(
            ctx.getOrCreateChild('panel:1', () => panel(1)),
            { ...naturalLayoutProposal, x: { kind: 'exact', value: 80 } },
            'both',
          ),
        ).toStrictEqual({ kind: 'resolved', result: { axis: 'both', width: 80, height: 6 } });
        const pad = Number.MAX_VALUE / 4;
        expect(
          ctx.tryMeasureChild(
            ctx.getOrCreateChild('panel:pad', () => panel(pad)),
            naturalLayoutProposal,
            'y',
          ),
        ).toStrictEqual({
          kind: 'resolved',
          result: { axis: 'y', height: pad * 2 },
        });
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: () => ({ children: [] }),
    });
    compileTestResultWithArtifacts(
      { version: 1, type: 'scene', children: [{ namespace: 'measurement', type: 'parent' }] },
      { composites: [host, largeLeaf, surfaceDefinition] },
    );
  });

  it('contribution 查询在精确轴上直接短路，不触发子项测量', () => {
    let childMeasures = 0;
    const spyLeaf = defineComposite({
      namespace: 'surface-test',
      type: 'spy',
      schema: CompositeBaseSchema.extend({ namespace: literal('surface-test'), type: literal('spy') }),
      prepare: () => undefined,
      compose: () => ({ children: [] }),
      layout: (_, request) => {
        childMeasures++;
        if (request.kind === 'contribution') {
          const { axis } = request;
          return {
            kind: 'contribution',
            contribution:
              axis === 'x'
                ? { axis, width: 10 }
                : axis === 'y'
                  ? { axis, height: 10 }
                  : { axis, width: 10, height: 10 },
          };
        }
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 10, height: 10 }, outputInput: undefined },
        };
      },
    });
    const host = defineComposite({
      namespace: 'surface-test',
      type: 'exact-probe',
      schema: CompositeBaseSchema.extend({ namespace: literal('surface-test'), type: literal('exact-probe') }),
      prepare: (_, ctx) =>
        ctx.getOrCreateChild('panel', () =>
          createSurface({ padding: 4, child: { namespace: 'surface-test', type: 'spy' } }),
        ),
      layout: (panel, _, ctx) => {
        expect(
          ctx.tryMeasureChild(panel, { ...naturalLayoutProposal, x: { kind: 'exact', value: 50 } }, 'x'),
        ).toStrictEqual({ kind: 'resolved', result: { axis: 'x', width: 50 } });
        expect(
          ctx.tryMeasureChild(panel, { ...naturalLayoutProposal, y: { kind: 'exact', value: 30 } }, 'y'),
        ).toStrictEqual({ kind: 'resolved', result: { axis: 'y', height: 30 } });
        expect(
          ctx.tryMeasureChild(panel, { x: { kind: 'exact', value: 50 }, y: { kind: 'exact', value: 30 } }, 'both'),
        ).toStrictEqual({ kind: 'resolved', result: { axis: 'both', width: 50, height: 30 } });
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: () => ({ children: [] }),
    });

    compileTestResult(
      { type: 'scene', version: 1, children: [{ namespace: 'surface-test', type: 'exact-probe' }] },
      { composites: [host, spyLeaf, surfaceDefinition] },
    );
    expect(childMeasures).toBe(0);
  });
});
