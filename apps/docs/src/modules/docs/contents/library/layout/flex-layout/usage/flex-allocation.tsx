import { layoutGuides } from '@retikz/layout';
import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import { defineFlexPreview } from '../preview';
import { previewControlContract } from './flex-allocation.controls';

export { createPreviewControlContract } from './flex-allocation.controls';
export const previewControls = previewControlContract.controls;

const preview = defineFlexPreview(previewControlContract, values => (
  <Layout
    viewBox={{
      x: -16,
      y: -16,
      width: values.width + 32,
      height: values.basis < 56 || values.width < 240 ? 156 : 136,
    }}
  >
    <FlexLayout
      guides={layoutGuides}
      size={{ x: { kind: 'fixed', value: values.width }, y: { kind: 'content' } }}
      padding={12}
      gap={8}
      alignItems="center"
    >
      <FlexLayoutItem itemKey="a" basis={values.basis} min={32} grow={values.grow} shrink={1}>
        <Node text="First Node" layout={{ minimumSize: { width: 32, height: 36 } }} style={{ stroke: 'dodgerblue' }} />
      </FlexLayoutItem>
      <FlexLayoutItem itemKey="b" basis={values.basis} min={32} grow={0} shrink={values.shrink}>
        <Node text="Secondary Node" layout={{ minimumSize: { width: 32, height: 36 } }} style={{ stroke: 'gray' }} />
      </FlexLayoutItem>
      <FlexLayoutItem itemKey="c" basis={values.basis} min={32} grow={1} shrink={1}>
        <Node text="Third Node" layout={{ minimumSize: { width: 32, height: 36 } }} style={{ stroke: 'gray' }} />
      </FlexLayoutItem>
    </FlexLayout>
  </Layout>
));

export const previewSource = preview.source;

/** 当前功能的交互示例 */
const Demo: FC = preview.Component;
export default Demo;
