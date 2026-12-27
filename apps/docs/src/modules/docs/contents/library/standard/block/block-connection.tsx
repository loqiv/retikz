import { Draw, Layout, Node } from '@retikz/react';
import {
  Block,
  BlockTitle,
  BlockHeader,
  BlockDescription,
  BlockField,
  BlockSection,
} from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { blockConnectionI18n } from './block-connection.i18n';

/** boundary 覆盖 Surface padding */
const surfaceBoundary = { type: 'rectangle', params: { fit: 'tight', gap: 8.5 } } as const;

/** 固定当前 Block 高度的垂直中点 */
const blockCenterY = 57.6;

/** 连接示例语言 */
export type BlockConnectionProps = { lang?: Lang };

/** Path 分别连接 Block 整体与具体 Section host */
const Demo: FC<BlockConnectionProps> = props => {
  const { lang = 'zh' } = props;
  return (
    <Layout>
      <Block id="user" size={{ x: { kind: 'fixed', value: 240 } }}>
        <BlockHeader>
          <BlockTitle text="User" />
          <BlockDescription text={blockConnectionI18n[lang].description} />
        </BlockHeader>
        <BlockSection id="user.fields" title={blockConnectionI18n[lang].fields}>
          <BlockField id="email" label="email" value="string" />
        </BlockSection>
      </Block>
      <Node
        id="caller"
        position={[-150, blockCenterY]}
        shape={{ type: 'rectangle', params: { cornerRadius: 6 } }}
        layout={{ padding: 8 }}
      >
        {blockConnectionI18n[lang].caller}
      </Node>
      <Node
        id="validator"
        position={[430, blockCenterY]}
        shape={{ type: 'rectangle', params: { cornerRadius: 6 } }}
        layout={{ padding: 8 }}
      >
        {blockConnectionI18n[lang].validator}
      </Node>
      <Draw
        style={{ dashPattern: [6, 4] }}
        arrow="->"
        way={[{ id: 'caller', anchor: 'right' }, '-|-', { id: 'user', anchor: 'left', boundary: surfaceBoundary }]}
      />
      <Draw
        style={{ dashPattern: [6, 4] }}
        arrow="->"
        way={[{ id: 'validator', anchor: 'left' }, '-|-', { id: 'email', anchor: 'out' }]}
      />
    </Layout>
  );
};

export default Demo;
