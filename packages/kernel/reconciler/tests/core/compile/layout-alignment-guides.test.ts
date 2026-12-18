import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import type {
  AnyCompositeDefinition,
  IRChild,
  IRScene,
  LayoutAlignmentGuide,
  CompositeLayoutContext,
} from '../../../../core/src';
import {
  CompositeBaseSchema,
  defineComposite,
  LayoutChildProbeKind,
  naturalLayoutProposal,
} from '../../../../core/src';
import { compileTestResult } from '../../helpers/compilation';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';

type MutableGuide = {
  name: string;
  dimension: 'x' | 'y';
  position: number;
};

const sceneOf = (child: IRChild): IRScene => ({
  version: 1,
  type: 'scene',
  children: [child],
});

const explicitGuideDefinition = (guides: ReadonlyArray<LayoutAlignmentGuide>) =>
  defineComposite({
    namespace: 'test',
    type: 'explicitGuides',
    schema: CompositeBaseSchema.extend({
      namespace: literal('test'),
      type: literal('explicitGuides'),
    }),
    prepare: source => source,
    layout: () => ({ kind: 'layout', layout: { ...emptyFixtureLayout().layout, alignmentGuides: guides } }),
    compose: () => ({ children: [] }),
  });

const resolvedGuides = (context: CompositeLayoutContext, child: IRChild) => {
  const probe = context.tryLayoutChild(
    context.getOrCreateChild('guides', () => child),
    naturalLayoutProposal,
  );
  if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
  const guides = context.getAlignmentGuides(probe.result);
  const visual = context.tryMeasureVisualBounds(probe.result);
  if (visual.kind === 'failed') return context.raise(visual.failure);
  return guides.length ? guides : undefined;
};

const probeGuidesOf = (
  child: IRChild,
  composites: ReadonlyArray<AnyCompositeDefinition> = [],
): ReadonlyArray<LayoutAlignmentGuide> | undefined => {
  let guides: ReadonlyArray<LayoutAlignmentGuide> | undefined;
  const inspector = defineComposite({
    namespace: 'test',
    type: 'guideInspector',
    schema: CompositeBaseSchema.extend({
      namespace: literal('test'),
      type: literal('guideInspector'),
    }),
    prepare: source => source,
    compose: () => ({ children: [] }),
    layout: (_node, _req, context) => {
      guides = resolvedGuides(context, child);
      return emptyFixtureLayout();
    },
  });

  compileTestResult(sceneOf({ namespace: 'test', type: 'guideInspector' }), {
    composites: [...composites, inspector],
    padding: 0,
  });

  return guides;
};

const explicitGuideChild: IRChild = { namespace: 'test', type: 'explicitGuides' };

describe('布局对齐引导传播', () => {
  it('仅沿匹配维度平移对齐辅助线且裁剪不改变辅助线', () => {
    const explicit = explicitGuideDefinition([
      { name: 'column', dimension: 'x', position: 3 },
      { name: 'row', dimension: 'y', position: 4 },
    ]);

    const guides = probeGuidesOf(
      {
        type: 'scope',
        transforms: [{ kind: 'translate', x: 10, y: 20 }],
        clip: { kind: 'rect', params: { x: -100, y: -100, width: 200, height: 200 } },
        children: [explicitGuideChild],
      },
      [explicit],
    );

    expect(guides).toEqual([
      { name: 'column', dimension: 'x', position: 13 },
      { name: 'row', dimension: 'y', position: 24 },
    ]);
    expect(Object.isFrozen(guides)).toBe(true);
    expect(guides?.every(guide => Object.isFrozen(guide))).toBe(true);
  });

  it('拒绝有限参考线位置经变换后溢出的结果', () => {
    const explicit = explicitGuideDefinition([{ name: 'column', dimension: 'x', position: Number.MAX_VALUE }]);

    expect(() =>
      probeGuidesOf({ type: 'scope', transforms: [{ kind: 'scale', x: 2 }], children: [explicitGuideChild] }, [
        explicit,
      ]),
    ).toThrow(/guide.*position.*finite/i);
  });

  it.each([
    { position: 1e200, scale: 1e-200, expected: 1e-200 },
    { position: 1e-200, scale: 1e200, expected: 1e200 },
  ])('矩阵系数超出数值范围时保留有效的参考线位置：$scale', ({ position, scale, expected }) => {
    const explicit = explicitGuideDefinition([{ name: 'column', dimension: 'x', position }]);

    expect(
      probeGuidesOf(
        {
          type: 'scope',
          transforms: [
            { kind: 'scale', x: scale },
            { kind: 'scale', x: scale },
          ],
          children: [explicitGuideChild],
        },
        [explicit],
      ),
    ).toEqual([{ name: 'column', dimension: 'x', position: expected }]);
  });

  it('以与 Core 几何体相同的反向列表顺序应用变换链', () => {
    const explicit = explicitGuideDefinition([{ name: 'column', dimension: 'x', position: 3 }]);

    expect(
      probeGuidesOf(
        {
          type: 'scope',
          transforms: [
            { kind: 'translate', x: 10, y: 0 },
            { kind: 'scale', x: 2 },
          ],
          children: [explicitGuideChild],
        },
        [explicit],
      ),
    ).toEqual([{ name: 'column', dimension: 'x', position: 16 }]);
  });

  it('每个维度应用正负均匀或各向异性比例', () => {
    const explicit = explicitGuideDefinition([
      { name: 'column', dimension: 'x', position: 3 },
      { name: 'row', dimension: 'y', position: 4 },
    ]);

    expect(
      probeGuidesOf(
        {
          type: 'scope',
          transforms: [{ kind: 'scale', x: 2, y: -3 }],
          children: [explicitGuideChild],
        },
        [explicit],
      ),
    ).toEqual([
      { name: 'column', dimension: 'x', position: 6 },
      { name: 'row', dimension: 'y', position: -12 },
    ]);
    expect(
      probeGuidesOf(
        {
          type: 'scope',
          transforms: [{ kind: 'scale', x: -2 }],
          children: [explicitGuideChild],
        },
        [explicit],
      ),
    ).toEqual([
      { name: 'column', dimension: 'x', position: -6 },
      { name: 'row', dimension: 'y', position: -8 },
    ]);
  });

  it('仅省略对应缩放维度为零的辅助线', () => {
    const explicit = explicitGuideDefinition([
      { name: 'column', dimension: 'x', position: 3 },
      { name: 'row', dimension: 'y', position: 4 },
    ]);

    expect(
      probeGuidesOf({ type: 'scope', transforms: [{ kind: 'scale', x: 2, y: 0 }], children: [explicitGuideChild] }, [
        explicit,
      ]),
    ).toEqual([{ name: 'column', dimension: 'x', position: 6 }]);
    expect(
      probeGuidesOf({ type: 'scope', transforms: [{ kind: 'scale', x: 0, y: 2 }], children: [explicitGuideChild] }, [
        explicit,
      ]),
    ).toEqual([{ name: 'row', dimension: 'y', position: 8 }]);
  });

  it('将整圈旋转归一为恒等变换且有效旋转后不恢复辅助线', () => {
    const explicit = explicitGuideDefinition([{ name: 'row', dimension: 'y', position: 4 }]);

    expect(
      probeGuidesOf(
        {
          type: 'scope',
          transforms: [
            { kind: 'rotate', degrees: 720, pivot: [1e20, -1e20] },
            { kind: 'translate', x: 100, y: 3 },
          ],
          children: [explicitGuideChild],
        },
        [explicit],
      ),
    ).toEqual([{ name: 'row', dimension: 'y', position: 7 }]);
    expect(
      probeGuidesOf(
        {
          type: 'scope',
          transforms: [
            { kind: 'rotate', degrees: 90 },
            { kind: 'rotate', degrees: -90 },
            { kind: 'translate', x: 0, y: 3 },
          ],
          children: [explicitGuideChild],
        },
        [explicit],
      ),
    ).toBeUndefined();
  });
});

describe('布局对齐辅助线所有权', () => {
  it('传播一个明确的结构 Scope 后代并省略重复的后代键', () => {
    const one = probeGuidesOf({
      type: 'scope',
      children: [
        {
          type: 'node',
          position: [0, 0],
          text: 'A',
          layout: { padding: 0, margin: 0 },
        },
        {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [10, 0] },
          ],
        },
      ],
    });
    const duplicate = probeGuidesOf({
      type: 'scope',
      children: [
        {
          type: 'node',
          position: [0, 0],
          text: 'A',
          layout: { padding: 0, margin: 0 },
        },
        {
          type: 'node',
          position: [20, 0],
          text: 'B',
          layout: { padding: 0, margin: 0 },
        },
      ],
    });

    expect(one?.map(guide => guide.name)).toEqual(['first-baseline', 'last-baseline']);
    expect(Object.isFrozen(one)).toBe(true);
    expect(one?.every(guide => Object.isFrozen(guide))).toBe(true);
    expect(duplicate).toBeUndefined();
  });

  it('仅公开显式的复合辅助线，并且不会从回放子项中推断它们', () => {
    const explicit = defineComposite({
      namespace: 'test',
      type: 'explicitContainer',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('explicitContainer'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const child = resolvedGuides(context, {
          type: 'node',
          position: [0, 0],
          text: 'A',
          layout: { padding: 0, margin: 0 },
        });
        if (child === undefined) throw new Error('expected child baseline guides');

        const laid = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({
            type: 'node',
            position: [0, 0],
            text: 'A',
            layout: { padding: 0, margin: 0 },
          })),
          naturalLayoutProposal,
        );
        if (laid.kind === LayoutChildProbeKind.Failed) return context.raise(laid.failure);

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid.result),
            alignmentGuides: [{ name: 'container', dimension: 'x', position: 12 }],
            placements: [{ layout: laid.result }],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const inferred = defineComposite({
      namespace: 'test',
      type: 'implicitContainer',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('implicitContainer'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({
            type: 'node',
            position: [0, 0],
            text: 'A',
            layout: { padding: 0, margin: 0 },
          })),
          naturalLayoutProposal,
        );
        if (laid.kind === LayoutChildProbeKind.Failed) return context.raise(laid.failure);

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid.result),
            placements: [{ layout: laid.result }],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    expect(probeGuidesOf({ namespace: 'test', type: 'explicitContainer' }, [explicit])).toEqual([
      { name: 'container', dimension: 'x', position: 12 },
    ]);
    expect(probeGuidesOf({ namespace: 'test', type: 'implicitContainer' }, [inferred])).toBeUndefined();
  });

  it('验证重复和非有限显式辅助线', () => {
    const duplicate = explicitGuideDefinition([
      { name: 'same', dimension: 'x', position: 1 },
      { name: 'same', dimension: 'x', position: 2 },
    ]);
    const nonFinite = explicitGuideDefinition([{ name: 'bad', dimension: 'y', position: Number.POSITIVE_INFINITY }]);

    expect(() => probeGuidesOf(explicitGuideChild, [duplicate])).toThrow(/duplicate.*x.*same|x.*same.*duplicate/i);
    expect(() => probeGuidesOf(explicitGuideChild, [nonFinite])).toThrow(/guide.*position.*finite/i);
  });

  it('在验证之前读取每个显式引导字段和数组项一次并将其分离', () => {
    const fieldReads = new Map<PropertyKey, number>();
    const guardedGuide = new Proxy({ name: 'origin', dimension: 'x', position: 1 } as const, {
      get: (target, property, receiver) => {
        const count = (fieldReads.get(property) ?? 0) + 1;
        fieldReads.set(property, count);
        if (count > 1) throw new Error(`alignment guide field '${String(property)}' was read more than once`);

        return Reflect.get(target, property, receiver);
      },
    });
    const arrayReads = new Map<PropertyKey, number>();
    const guardedGuides = new Proxy([guardedGuide], {
      get: (target, property, receiver) => {
        const count = (arrayReads.get(property) ?? 0) + 1;
        arrayReads.set(property, count);
        if (count > 1) throw new Error(`alignment guide array '${String(property)}' was read more than once`);

        return Reflect.get(target, property, receiver);
      },
    });
    const explicit = explicitGuideDefinition(guardedGuides);

    expect(probeGuidesOf(explicitGuideChild, [explicit])).toEqual([{ name: 'origin', dimension: 'x', position: 1 }]);
    expect([...fieldReads.values()]).toEqual([...fieldReads.values()].map(() => 1));
    expect([...arrayReads.values()]).toEqual([...arrayReads.values()].map(() => 1));
  });

  it('在编译子项前隔离组件返回的辅助线', () => {
    const sourceGuides: Array<MutableGuide> = [{ name: 'origin', dimension: 'x', position: 12 }];
    const mutator = defineComposite({
      namespace: 'test',
      type: 'mutateGuides',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('mutateGuides') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => {
        sourceGuides[0].position = 99;
        sourceGuides.push({ name: 'late', dimension: 'y', position: 8 });
        return { children: [] };
      },
    });
    const explicit = defineComposite({
      namespace: 'test',
      type: 'explicitGuides',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('explicitGuides') }),
      prepare: source => source,
      layout: () => ({ kind: 'layout', layout: { ...emptyFixtureLayout().layout, alignmentGuides: sourceGuides } }),
      compose: () => ({
        children: [{ namespace: 'test', type: 'mutateGuides' }],
      }),
    });

    expect(probeGuidesOf(explicitGuideChild, [explicit, mutator])).toEqual([
      { name: 'origin', dimension: 'x', position: 12 },
    ]);
    expect(sourceGuides).toEqual([
      { name: 'origin', dimension: 'x', position: 99 },
      { name: 'late', dimension: 'y', position: 8 },
    ]);
    expect(Object.isFrozen(sourceGuides)).toBe(false);
    expect(Object.isFrozen(sourceGuides[0])).toBe(false);
  });

  it('分离并冻结每个面向结果的辅助线实例', () => {
    const sourceGuides: Array<MutableGuide> = [{ name: 'origin', dimension: 'x', position: 12 }];
    const explicit = explicitGuideDefinition(sourceGuides);
    let first: ReadonlyArray<LayoutAlignmentGuide> | undefined;
    let second: ReadonlyArray<LayoutAlignmentGuide> | undefined;
    let firstResult: ReturnType<CompositeLayoutContext['tryLayoutChild']> | undefined;
    const inspector = defineComposite({
      namespace: 'test',
      type: 'doubleInspector',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('doubleInspector'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        firstResult = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => explicitGuideChild),
          naturalLayoutProposal,
        );
        if (firstResult.kind === LayoutChildProbeKind.Failed) return context.raise(firstResult.failure);

        first = context.getAlignmentGuides(firstResult.result);
        second = resolvedGuides(context, explicitGuideChild);

        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_node, _chosen, _context) => ({ children: [] }),
    });

    compileTestResult(sceneOf({ namespace: 'test', type: 'doubleInspector' }), {
      composites: [explicit, inspector],
      padding: 0,
    });
    sourceGuides[0].position = 99;

    expect(first).toEqual([{ name: 'origin', dimension: 'x', position: 12 }]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first?.[0])).toBe(true);
    expect(Object.isFrozen(firstResult)).toBe(true);

    if (firstResult?.kind === LayoutChildProbeKind.Resolved) {
      expect(Object.isFrozen(firstResult.result)).toBe(true);
    }

    expect(first).not.toBe(second);
    expect(first?.[0]).not.toBe(second?.[0]);
  });
});
