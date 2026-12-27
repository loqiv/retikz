import { block, blockContent, blockField } from '@retikz/standard-vanilla/block';
import { queue } from '@retikz/standard-vanilla/collection';
import { legend } from '@retikz/standard-vanilla/presentation';
import { circle } from '@retikz/standard-vanilla/shape';
import { scene } from '@retikz/vanilla';

export const fixtures = {
  circle: (ids: Array<string>) => scene(ids.map((id, i) => circle({ id, center: [i, 0], radius: 5, arrow: '->' }))),
  legend: (ids: Array<string>) =>
    scene([
      legend({
        content: {
          kind: 'items',
          items: ids.map(id => ({ key: id, sample: circle({ id, center: [0, 0], radius: 3 }) })),
        },
      }),
    ]),
  queue: (ids: Array<string>) => scene([queue({ items: ids.map(id => ({ id, content: id })) })]),
  block: (ids: Array<string>) =>
    scene([
      block({ children: [blockContent({ children: ids.map(id => blockField({ id, label: 'Key', value: id })) })] }),
    ]),
};
