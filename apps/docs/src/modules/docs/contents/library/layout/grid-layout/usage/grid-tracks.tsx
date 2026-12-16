import { layoutGuides } from '@retikz/layout';
import { GridLayout, GridLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import { defineGridPreview } from '../preview';
import { previewControlContract } from './grid-tracks.controls';

export { createPreviewControlContract } from './grid-tracks.controls';
export const previewControls = previewControlContract.controls;

const preview = defineGridPreview(previewControlContract, values => (
  <Layout
    viewBox={{
      x: -16,
      y: -16,
      width: values.width + 32,
      height: (values.width < 320 ? 156 : 124) + values.padding * 2,
    }}
  >
    <GridLayout
      guides={layoutGuides}
      columns={[
        { kind: 'fixed', value: 100 },
        { kind: 'fraction', factor: 1 },
        { kind: 'fraction', factor: values.factor },
      ]}
      size={{ x: { kind: 'fixed', value: values.width } }}
      padding={values.padding}
      gap={{ column: values.gap, row: 12 }}
      justifyItems="center"
      alignItems="center"
    >
      <GridLayoutItem itemKey="0">
        <Node text="First Node" style={{ stroke: 'dodgerblue' }} />
      </GridLayoutItem>
      <GridLayoutItem itemKey="1">
        <Node text="Secondary Node" style={{ stroke: 'darkorange' }} />
      </GridLayoutItem>
      <GridLayoutItem itemKey="2">
        <Node text="Third Node" style={{ stroke: 'seagreen' }} />
      </GridLayoutItem>
      <GridLayoutItem itemKey="3">
        <Node text="Fourth Node" style={{ stroke: 'gray' }} />
      </GridLayoutItem>
    </GridLayout>
  </Layout>
));

export const previewSource = preview.source;

/** 本节 API 的交互示例，所有入口共享场景与检查配置 */
const Demo: FC = preview.Component;
export default Demo;
