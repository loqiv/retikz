import { Block, BlockContent, BlockField } from '@retikz/standard-react/block';
import { Queue, QueueItem } from '@retikz/standard-react/collection';
import { Legend, LegendItem } from '@retikz/standard-react/presentation';
import { Circle } from '@retikz/standard-react/shape';

export const fixtures = {
  circle: (ids: Array<string>) => (
    <>
      {ids.map((id, i) => (
        <Circle key={id} id={id} center={[i, 0]} radius={5} arrow="->" />
      ))}
    </>
  ),
  legend: (ids: Array<string>) => (
    <Legend kind="items">
      {ids.map(id => (
        <LegendItem key={id} itemKey={id} sample={<Circle id={id} center={[0, 0]} radius={3} />} />
      ))}
    </Legend>
  ),
  queue: (ids: Array<string>) => (
    <Queue>
      {ids.map(id => (
        <QueueItem key={id} id={id} text={id} />
      ))}
    </Queue>
  ),
  block: (ids: Array<string>) => (
    <Block>
      <BlockContent>
        {ids.map(id => (
          <BlockField key={id} id={id} label="Key" value={id} />
        ))}
      </BlockContent>
    </Block>
  ),
};
