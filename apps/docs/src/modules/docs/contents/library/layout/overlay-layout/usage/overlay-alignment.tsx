import { layoutGuides } from '@retikz/layout';
import { OverlayLayout, OverlayLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import { defineOverlayPreview } from '../preview';
import { previewControlContract } from './overlay-alignment.controls';

export { createPreviewControlContract } from './overlay-alignment.controls';
export const previewControls = previewControlContract.controls;

const preview = defineOverlayPreview(previewControlContract, values => (
  <Layout viewBox={{ x: -16, y: -16, width: 332, height: 182 }}>
    <OverlayLayout
      guides={layoutGuides}
      size={{ x: { kind: 'fixed', value: 300 }, y: { kind: 'fixed', value: 150 } }}
      padding={12}
      justifyItems={values.justifyItems}
    >
      <OverlayLayoutItem alignSelf="start">
        <Node text="First Node" style={{ stroke: 'dodgerblue' }} />
      </OverlayLayoutItem>
      <OverlayLayoutItem
        alignSelf="end"
        {...(values.justifySelf === 'auto' ? {} : { justifySelf: values.justifySelf })}
      >
        <Node text="Secondary Node" style={{ stroke: 'darkorange' }} />
      </OverlayLayoutItem>
    </OverlayLayout>
  </Layout>
));

export const previewSource = preview.source;

/** 本节 API 的交互示例，所有入口共享场景与检查配置 */
const Demo: FC = preview.Component;
export default Demo;
