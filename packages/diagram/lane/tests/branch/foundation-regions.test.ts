import { CompositeBaseSchema, defineComposite, naturalLayoutProposal } from '@retikz/core';
import type { IRScope } from '@retikz/core';
import { expect, it } from 'vitest';
import { literal } from 'zod';

import { resolveLaneFoundation, resolveLaneDefinitionOptions } from '../../src/_lane';
import { layoutLaneFoundation, buildLaneFoundation } from '../../src/_lane/foundation/compose';
import { compileTestResultWithArtifacts } from '../helpers/compilation';

it('直接绘图区使用内槽下限，空视觉不随面板内边距平移', () => {
  const drawing: IRScope = { type: 'scope', children: [] };
  const proposal = { ...naturalLayoutProposal, x: { kind: 'range' as const, min: 300 } };
  const registries = resolveLaneDefinitionOptions({});
  const definition = defineComposite({
    namespace: 'test',
    type: 'regions',
    schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('regions') }),
    prepare: (_, ctx) => ctx.getOrCreateChild('drawing', () => drawing),
    layout: (handle, _, ctx) => {
      const selected = ctx.tryLayoutChild(handle, naturalLayoutProposal);
      if (selected.kind === 'failed') return ctx.raise(selected.failure);
      const foundation = resolveLaneFoundation(
        { frame: { padding: 12 } },
        { theme: ctx.theme, laneThemeDefinitions: registries.laneThemeDefinitions },
      );
      const measured = layoutLaneFoundation({
        foundation,
        drawing,
        selected: selected.result,
        context: ctx,
        request: { kind: 'contribution', axis: 'x', proposal },
        payload: undefined,
      });
      expect(measured).toEqual({ kind: 'contribution', contribution: { axis: 'x', width: 300 } });
      return layoutLaneFoundation({
        foundation,
        drawing,
        selected: selected.result,
        context: ctx,
        request: { kind: 'layout', proposal },
        payload: undefined,
      });
    },
    compose: (_, { outputInput, allocationBounds }, ctx) => {
      const frame = buildLaneFoundation(outputInput.panel, ctx);
      expect(allocationBounds.width).toBe(300);
      expect(frame.regions!.drawing.visualBounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
      return { children: frame.children };
    },
  });
  compileTestResultWithArtifacts(
    { type: 'scene', version: 1, children: [{ namespace: 'test', type: 'regions' }] },
    { composites: [definition] },
  );
});
