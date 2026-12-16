import { scene } from '@retikz/vanilla';

import { block, blockContent, blockField } from '../src/block';
import { queue } from '../src/collection';
import { legend } from '../src/presentation';
import { shape } from '../src/shape';

export const fixtures = {
  circle: (ids: Array<string>) =>
    scene(ids.map((id, i) => shape.circle({ id, center: [i, 0], radius: 5, arrow: '->' }))),
  legend: (ids: Array<string>) =>
    scene([
      legend({
        content: {
          kind: 'items',
          items: ids.map(id => ({ key: id, sample: shape.circle({ id, center: [0, 0], radius: 3 }) })),
        },
      }),
    ]),
  queue: (ids: Array<string>) => scene([queue({ items: ids.map(id => ({ id, content: id })) })]),
  block: (ids: Array<string>) =>
    scene([
      block({ children: [blockContent({ children: ids.map(id => blockField({ id, label: 'Key', value: id })) })] }),
    ]),
};
