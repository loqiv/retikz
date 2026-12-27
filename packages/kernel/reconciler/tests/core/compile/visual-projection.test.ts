import type { IRPosition, ScenePrimitive } from '@retikz/core';
import {
  definePath,
  defineComposite,
  CompositeBaseSchema,
  PathBaseSchema,
  calculateBoundsOfPrimitives,
} from '@retikz/core';
import { expect, it } from 'vitest';
import { literal } from 'zod';

import { compileTestResult } from '../../helpers/compilation';

for (const [width, height] of [
  [0, 0],
  [0, 7],
  [8, 0],
  [8, 7],
])
  for (const opacity of [0, 1]) {
    it('显式查询与采用的子图一致，保留空和退化边界 ' + [width, height, opacity].join('/'), () => {
      let layouts = 0,
        draws = 0;
      const path = definePath({
        name: 'dot',
        schema: PathBaseSchema.extend({ kind: literal('dot') }),
        layout: () => {
          layouts++;
          return { boundsPoints: [[4, 5] as IRPosition, [4 + width, 5 + height] as IRPosition], outputInput: null };
        },
        emit: (): Array<ScenePrimitive> => {
          draws++;
          return [{ type: 'rect', x: 4, y: 5, width, height, opacity, fill: '#aaa' }];
        },
      });
      const box = { x: 4, y: 5, width, height };
      const expected = opacity ? box : undefined;
      const parent = defineComposite({
        namespace: 'test',
        type: 'panel',
        schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('panel') }),
        prepare: (_, ctx) =>
          ctx.getOrCreateChild('part', () => ({
            type: 'path',
            kind: 'dot',
            children: [
              { type: 'step', kind: 'move', to: [4, 5] },
              { type: 'step', kind: 'line', to: [5, 6] },
            ],
          })),
        layout: (handle, { proposal }, ctx) => {
          const child = ctx.tryLayoutChild(handle, proposal);
          if (child.kind === 'failed') return ctx.raise(child.failure);
          expect(draws).toBe(0);
          for (let pass = 0; pass < 2; pass++)
            expect(ctx.tryMeasureVisualBounds(child.result)).toStrictEqual({ kind: 'resolved', result: expected });
          return {
            kind: 'layout',
            layout: { allocationBounds: box, placements: [{ layout: child.result }], outputInput: child.result },
          };
        },
        compose: (_handle, { outputInput }, ctx) => {
          expect(ctx.measureVisualBounds(outputInput)).toEqual(expected);
          return { children: [ctx.placeChild(outputInput)] };
        },
      });
      const { scene } = compileTestResult(
        { version: 1, type: 'scene', children: [{ namespace: 'test', type: 'panel' }] },
        { paths: [path], composites: [parent], padding: 0 },
      );
      expect(calculateBoundsOfPrimitives(scene.primitives, scene.resources, 'measurement')).toEqual(expected);
      expect([layouts, draws]).toEqual([1, 1]);
    });
  }

for (const degrees of [0, 37])
  for (const clipped of [false, true])
    for (const shouldCaptureArtifacts of [false, true])
      for (const opacity of [0, 1]) {
        it(
          '点和偏移矩形分组后的视觉与正式绘制一致 ' + [degrees, clipped, shouldCaptureArtifacts, opacity].join('/'),
          () => {
            const queries: Array<unknown> = [];
            let queryVisual = true;
            const path = definePath({
              name: 'pair',
              schema: PathBaseSchema.extend({ kind: literal('pair') }),
              layout: () => ({ boundsPoints: [[4, 5] as IRPosition, [50, 40] as IRPosition], outputInput: null }),
              emit: (): Array<ScenePrimitive> => [
                { type: 'rect', x: 4, y: 5, width: 0, height: 0, fill: '#aaa', opacity },
                { type: 'rect', x: 40, y: 30, width: 10, height: 10, fill: '#333' },
              ],
            });
            const parent = defineComposite({
              namespace: 'test',
              type: 'frame',
              schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('frame') }),
              prepare: (_, ctx) =>
                ctx.getOrCreateChild('picture', () => ({
                  type: 'scope',
                  transforms: [{ kind: 'rotate', degrees, pivot: 'center' }],
                  clip: clipped ? { kind: 'rect', params: { x: 10, y: 10, width: 37, height: 27 } } : undefined,
                  children: [
                    {
                      type: 'path',
                      kind: 'pair',
                      children: [
                        { type: 'step', kind: 'move', to: [4, 5] },
                        { type: 'step', kind: 'line', to: [50, 40] },
                      ],
                    },
                  ],
                })),
              layout: (handle, { proposal }, ctx) => {
                const child = ctx.tryLayoutChild(handle, proposal);
                if (child.kind === 'failed') return ctx.raise(child.failure);
                if (queryVisual) {
                  const visual = ctx.tryMeasureVisualBounds(child.result);
                  if (visual.kind === 'failed') return ctx.raise(visual.failure);
                  queries.push(visual.result);
                }
                return {
                  kind: 'layout',
                  layout: {
                    allocationBounds: { x: 4, y: 5, width: 46, height: 35 },
                    placements: [{ layout: child.result }],
                    outputInput: child.result,
                  },
                };
              },
              compose: (_, { outputInput }, ctx) => {
                if (queryVisual) queries.push(ctx.measureVisualBounds(outputInput));
                return { children: [ctx.placeChild(outputInput)] };
              },
            });
            const compile = () =>
              compileTestResult(
                { version: 1, type: 'scene', children: [{ namespace: 'test', type: 'frame' }] },
                { paths: [path], composites: [parent], padding: 0 },
                { shouldCaptureArtifacts },
              );
            const { scene } = compile();
            queryVisual = false;
            expect(compile().scene).toStrictEqual(scene);
            const actual = calculateBoundsOfPrimitives(scene.primitives, scene.resources, 'measurement');
            expect(actual).toBeDefined();
            expect(queries).toStrictEqual([actual, actual]);
            if (!degrees && !clipped)
              expect(actual).toEqual(
                opacity ? { x: 4, y: 5, width: 46, height: 35 } : { x: 40, y: 30, width: 10, height: 10 },
              );
          },
        );
      }
