import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

/**
 * 阴影预设档位（$shadow.sm → $shadow.2xl）
 * @description shadow 接受主题投影 Token 引用（`$shadow.sm` 到 `$shadow.2xl`）；档位越大投影越远越柔。
 */
const Demo: FC = () => (
  <Layout>
    <Node
      position={[-220, 0]}
      shape="rectangle"
      style={{ fill: 'white', shadow: '$shadow.sm' }}
      layout={{ padding: 12 }}
    >
      $shadow.sm
    </Node>
    <Node
      position={[-130, 0]}
      shape="rectangle"
      style={{ fill: 'white', shadow: '$shadow.md' }}
      layout={{ padding: 12 }}
    >
      $shadow.md
    </Node>
    <Node
      position={[-40, 0]}
      shape="rectangle"
      style={{ fill: 'white', shadow: '$shadow.lg' }}
      layout={{ padding: 12 }}
    >
      $shadow.lg
    </Node>
    <Node position={[50, 0]} shape="rectangle" style={{ fill: 'white', shadow: '$shadow.xl' }} layout={{ padding: 12 }}>
      $shadow.xl
    </Node>
    <Node
      position={[150, 0]}
      shape="rectangle"
      style={{ fill: 'white', shadow: '$shadow.2xl' }}
      layout={{ padding: 12 }}
    >
      $shadow.2xl
    </Node>
  </Layout>
);

export default Demo;
