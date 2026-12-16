import { layoutGuides } from '@retikz/layout';
import { convertReactToInputScene } from '@retikz/react';
import { normalizeScene } from '@retikz/vanilla';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { fixture } from './_fixture';

for (const count of [16, 128])
  for (const nested of [false, true]) {
    const name = nested ? 'track' : 'flex';
    defineBenchmark(
      {
        id: 'convert/' + name + '/n=' + count,
        dimensions: ['JSX → InputScene', nested ? 'Track 空槽、裸槽与包装槽' : 'Flex 单层', count + ' 项'],
      },
      () => {
        const ids = Array.from({ length: count }, (_, i) => 'cell-' + i);
        const input = fixture(ids, nested);
        return {
          run: () => convertReactToInputScene(input),
          verify: output => {
            const result = normalizeScene(output);
            const children = ids.map(id =>
              nested
                ? {
                    kind: 'track',
                    key: id,
                    slots: [
                      null,
                      { type: 'flex', children: [{ child: { id } }] },
                      {
                        justify: 'end',
                        child: {
                          type: 'grid',
                          children: [{ child: { type: 'overlay', children: [{ child: { id: id + '-mark' } }] } }],
                        },
                      },
                    ],
                  }
                : { kind: 'flex', key: id, child: { id } },
            );
            expect(result.ir.children).toMatchObject([{ namespace: 'layout', type: name, children }]);
            const roots = result.contributions.flatMap(c => c.roots);
            expect(roots).toEqual(
              expect.arrayContaining(
                (nested ? ['track', 'flex', 'grid', 'overlay'] : ['flex']).map(type => ({
                  capability: 'composite',
                  namespace: 'layout',
                  type,
                })),
              ),
            );
            if (nested)
              expect(result.runtimeInputs).toEqual(
                ids.map((_, index) => ({
                  path: ['children', 0, 'children', index, 'slots', 2, 'child'],
                  input: { guides: layoutGuides },
                })),
              );
            else expect(result.runtimeInputs).toBeUndefined();
          },
        };
      },
    );
  }
