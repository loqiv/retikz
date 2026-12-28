import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import type { IRPathBase, PathDefinition, PathDefinitionLayoutContext, PathLayoutPart } from '@retikz/core';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../../scripts/benchmarks/scenario';
import type { PathEmitOutput } from '../../src/compile';
import { BUILTIN_PATHS } from '../../src/providers/path';
import { resolvePathLabelColors, resolvePathLabelContent } from '../../src/resolve/path/resolve';

// 注册表擦除了泛型；此处验证已知的内置 stroke 委托契约
const stroke = BUILTIN_PATHS.get('stroke')! as PathDefinition<IRPathBase, PathLayoutPart<'stroke'>>;
for (const empty of [false, true]) {
  defineBenchmark(
    {
      id: `providers/path/stroke/${empty}`,
      dimensions: ['Path dispatch', empty ? '空结果' : '固定宿主结果', '单次委托'],
    },
    () => {
      const path: PathDefinitionLayoutContext['path'] = { type: 'path', children: [] };
      const result: PathEmitOutput | null = empty
        ? null
        : {
            primitives: [
              {
                type: 'path',
                commands: [
                  { kind: 'move', to: [0, 0] },
                  { kind: 'line', to: [10, 0] },
                ],
              },
            ],
            boundsPoints: [
              [0, 0],
              [10, 0],
            ],
          };
      let receivedPath: IRPathBase | undefined;
      const part =
        result === null ? null : ({ boundsPoints: result.boundsPoints } as unknown as PathLayoutPart<'stroke'>);
      const unexpected = (): never => {
        throw Error('Unexpected label');
      };
      const context: PathDefinitionLayoutContext = {
        path,
        layoutStroke: subject => {
          receivedPath = subject;
          return part;
        },
        materializePath: () => [],
        resolveHostLabel: label =>
          resolvePathLabelContent(resolvePathLabelColors(label, undefined, DEFAULT_CANONICAL_THEME, []), false, {
            rootFontSize: 16,
            isInlineMathEnabled: false,
          }),
        layoutHostLabels: unexpected,
        layoutBoundaryLabels: unexpected,
        strokeGeometry: {
          strokeWidth: 1,
          isStrokeEnabled: false,
          lineCap: 'butt',
          lineJoin: 'miter',
          dashPattern: [],
          dashOffset: 0,
        },
        round: Math.round,
      };
      return {
        run: () => {
          const layout = stroke.layout(context);
          return layout === null
            ? null
            : stroke.emit(
                {
                  path,
                  round: Math.round,
                  appearance: { isStrokeEnabled: false },
                  emitPart: value => {
                    if (value !== part) throw Error('wrong selection');
                    return result!.primitives;
                  },
                },
                layout.outputInput,
              );
        },
        verify: actual => {
          expect(actual).toBe(result?.primitives ?? null);
          expect(receivedPath).toBeUndefined();
        },
      };
    },
  );
}
