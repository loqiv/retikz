import type { ScenePrimitive } from '@retikz/core';
import { defineComposite, CompositeBaseSchema, calculateBoundsOfPrimitives } from '@retikz/core';
import { expect, it } from 'vitest';
import { literal } from 'zod';

import { BUILTIN_SHAPES } from '../../../../core/src/providers/shape/shape';
import { compileTestResult } from '../../helpers/compilation';

const rectangle = BUILTIN_SHAPES.get('rectangle')!;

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
      const shape = {
        ...rectangle,
        name: 'dot',
        computeCircumscribedGeometry: (...args: Parameters<typeof rectangle.computeCircumscribedGeometry>) => {
          layouts++;
          return rectangle.computeCircumscribedGeometry(...args);
        },
        emit: (): Array<ScenePrimitive> => {
          draws++;
          return [{ type: 'rect', x: 4, y: 5, width, height, opacity, fill: '#aaa' }];
        },
      };
      const box = { x: 4, y: 5, width, height };
      const expected = opacity ? box : undefined;
      const parent = defineComposite({
        namespace: 'test',
        type: 'panel',
        schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('panel') }),
        prepare: (_, ctx) =>
          ctx.getOrCreateChild('part', () => ({
            type: 'node',
            shape: 'dot',
            position: [4, 5],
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
        { shapes: [shape], composites: [parent], padding: 0 },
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
            const shape = {
              ...rectangle,
              name: 'pair',
              emit: (): Array<ScenePrimitive> => [
                { type: 'rect', x: 4, y: 5, width: 0, height: 0, fill: '#aaa', opacity },
                { type: 'rect', x: 40, y: 30, width: 10, height: 10, fill: '#333' },
              ],
            };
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
                      type: 'node',
                      shape: 'pair',
                      position: [27, 22.5],
                      layout: { minimumSize: { width: 46, height: 35 }, padding: 0 },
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
                { shapes: [shape], composites: [parent], padding: 0 },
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
