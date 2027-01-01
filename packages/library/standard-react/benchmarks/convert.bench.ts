import { convertReactToInputScene } from '@retikz/react';
import { normalizeScene } from '@retikz/vanilla';
import { expect } from 'vitest';

import { defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import { fixtures } from './_fixture';

for (const count of [16, 128])
  for (const family of ['circle', 'ribbon', 'legend', 'queue', 'block'] as const) {
    defineBenchmark(
      { id: 'convert/' + family + '/n=' + count, dimensions: ['JSX → InputScene', family, count + ' 项'] },
      () => {
        const ids = Array.from({ length: count }, (_, i) => 'value-' + i);
        const input = fixtures[family](ids);
        return {
          run: () => convertReactToInputScene(input),
          verify: output => {
            const result = normalizeScene(output);
            const roots = result.contributions.flatMap(c => c.roots);
            const root = (type: string) => ({ capability: 'composite', namespace: 'standard', type });
            expect(roots).toContainEqual(root(family));
            const children = result.ir.children;
            if (family === 'circle')
              expect(children).toMatchObject(
                ids.map((id, i) => ({ type: 'circle', id, center: [i, 0], radius: 5, arrow: { end: {} } })),
              );
            if (family === 'ribbon')
              expect(children).toMatchObject(
                ids.map((id, i) => ({
                  type: 'ribbon',
                  id,
                  start: { position: [0, i * 16], width: 16, cap: 'round' },
                  end: { position: [120, i * 16 + 12], width: 12 },
                  crossSection: 'section',
                })),
              );
            if (family === 'legend') {
              expect(roots).toContainEqual(root('circle'));
              expect(result.contributions[0].providers.map(p => p.key)).toContainEqual({
                capability: 'composite',
                namespace: 'layout',
                type: 'track',
              });
              expect(children).toMatchObject([
                {
                  type: 'legend',
                  content: {
                    kind: 'items',
                    items: ids.map(id => ({ key: id, sample: { type: 'circle', id, radius: 3 } })),
                  },
                },
              ]);
            }
            if (family === 'queue')
              expect(children).toMatchObject([{ type: 'queue', items: ids.map(id => ({ id, content: id })) }]);
            if (family === 'block') {
              expect(roots).toContainEqual(root('blockField'));
              expect(children).toMatchObject([
                {
                  type: 'block',
                  children: [
                    {
                      type: 'blockContent',
                      children: ids.map(id => ({ type: 'blockField', id, label: 'Key', value: id })),
                    },
                  ],
                },
              ]);
            }
          },
        };
      },
    );
  }
