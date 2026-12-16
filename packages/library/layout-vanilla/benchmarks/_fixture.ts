import { layoutGuides } from '@retikz/layout';
import { node, scene } from '@retikz/vanilla';

import { flexLayout, gridLayout, overlayLayout, trackLayout } from '../src';

export function fixture(ids: Array<string>, nested: boolean) {
  const cell = (id: string) => ({ kind: 'flex' as const, key: id, child: node({ id, position: [0, 0] }) });
  if (!nested) return scene([flexLayout({ children: ids.map(cell) })]);
  return scene([
    trackLayout({
      children: ids.map(id => ({
        kind: 'track',
        key: id,
        slots: [
          null,
          flexLayout({ children: [cell(id)] }),
          {
            justify: 'end',
            child: gridLayout({
              guides: layoutGuides,
              columns: [{ kind: 'fixed', value: 24 }],
              children: [
                {
                  kind: 'grid',
                  child: overlayLayout({
                    children: [{ kind: 'overlay', child: node({ id: id + '-mark', position: [0, 0] }) }],
                  }),
                },
              ],
            }),
          },
        ],
      })),
    }),
  ]);
}
