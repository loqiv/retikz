import { Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import type { FC } from 'react';

/** 展示四种接入方式共用的最小流带 */
const Demo: FC = () => (
  <Layout>
    <Ribbon
      start={{ position: [0, 0], width: 24 }}
      end={{ position: [180, 48], width: 14 }}
      style={{ fill: '#3b82f6', opacity: 0.72 }}
    />
  </Layout>
);

export default Demo;
