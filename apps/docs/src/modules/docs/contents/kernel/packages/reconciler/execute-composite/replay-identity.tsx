import { Draw, Layout } from '@retikz/react';
import { Map } from '@retikz/standard-react/collection';
import type { FC } from 'react';

/** 将选中的布局句柄关联到一次放置权 */
const ReplayIdentity: FC = () => (
  <Layout style={{ maxWidth: '100%', height: 'auto' }}>
    <Map
      position={[0, 0]}
      label={{ text: 'LayoutInstance.variantsByHandle · Map' }}
      defaultCell={{
        layout: { height: 36 },
        style: { font: { size: 13 } },
        key: { layout: { width: 90 } },
        value: { layout: { width: 155 } },
      }}
      entries={[{ key: { content: 'handle A' }, value: { content: 'variant A', id: 'source-token' } }]}
    />
    <Map
      position={[306, 0]}
      label={{ text: 'replayTransactions · WeakMap' }}
      defaultCell={{
        layout: { height: 36 },
        style: { font: { size: 13 } },
        key: { layout: { width: 90 } },
        value: { layout: { width: 185 } },
      }}
      entries={[{ key: { content: 'token A', id: 'target-token' }, value: { content: 'placement A · used: false' } }]}
    />
    <Draw way={['source-token.right', 'target-token.left']} arrow="->" />
  </Layout>
);
export default ReplayIdentity;
