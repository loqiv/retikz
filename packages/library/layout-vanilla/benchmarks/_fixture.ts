import { layoutGuides } from '@retikz/layout';
import { node, scene } from '@retikz/vanilla';

import { flexLayout, gridLayout, overlayLayout, trackLayout } from '../src';

export function fixture(ids: Array<string>, nested: boolean) {
  const cell = (id: string) => ({ key: id, child: node({ id, position: [0, 0] }) });
  if (!nested) return scene([flexLayout({ children: ids.map(cell) })]);
  return scene([
    trackLayout({
      children: ids.map(id => ({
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
                  child: overlayLayout({
                    children: [{ child: node({ id: id + '-mark', position: [0, 0] }) }],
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
