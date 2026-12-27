import { layoutGuides } from '@retikz/layout';
import {
  FlexLayout,
  FlexLayoutItem,
  GridLayout,
  GridLayoutItem,
  OverlayLayout,
  OverlayLayoutItem,
  TrackLayout,
  TrackLayoutItem,
  TrackLayoutSlot,
} from '@retikz/layout-react';
import { Node } from '@retikz/react';

export function fixture(ids: Array<string>, nested: boolean) {
  if (!nested)
    return (
      <FlexLayout>
        {ids.map(id => (
          <FlexLayoutItem key={id} itemKey={id}>
            <Node id={id} position={[0, 0]} />
          </FlexLayoutItem>
        ))}
      </FlexLayout>
    );
  return (
    <TrackLayout>
      {ids.map(id => (
        <TrackLayoutItem key={id} itemKey={id}>
          <TrackLayoutSlot />
          <FlexLayout>
            <FlexLayoutItem>
              <Node id={id} position={[0, 0]} />
            </FlexLayoutItem>
          </FlexLayout>
          <TrackLayoutSlot justify="end">
            <GridLayout guides={layoutGuides} columns={[{ kind: 'fixed', value: 24 }]}>
              <GridLayoutItem>
                <OverlayLayout>
                  <OverlayLayoutItem>
                    <Node id={id + '-mark'} position={[0, 0]} />
                  </OverlayLayoutItem>
                </OverlayLayout>
              </GridLayoutItem>
            </GridLayout>
          </TrackLayoutSlot>
        </TrackLayoutItem>
      ))}
    </TrackLayout>
  );
}
