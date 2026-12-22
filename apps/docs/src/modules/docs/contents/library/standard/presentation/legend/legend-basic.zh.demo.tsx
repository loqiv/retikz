import { Layout, Path, Step } from '@retikz/react';
import { Legend, LegendItem, LegendTitle } from '@retikz/standard-react/presentation';
import type { FC } from 'react';

/** 用真实线型样本解释逻辑关系语义 */
const Demo: FC = () => (
  <Layout>
    <Legend kind="items" gap={{ row: 10, column: 8 }} padding={12} sampleGap={12}>
      <LegendTitle>关系</LegendTitle>
      <LegendItem
        sample={
          <Path id="direct-line" style={{ stroke: 'dodgerblue', strokeWidth: 2, lineCap: 'round' }}>
            <Step kind="move" to={[0, 0]} />
            <Step kind="line" to={[42, 0]} />
          </Path>
        }
      >
        直接关系
      </LegendItem>
      <LegendItem
        sample={
          <Path
            id="indirect-line"
            style={{ stroke: 'dodgerblue', strokeWidth: 2, lineCap: 'round', dashPattern: [7, 5] }}
          >
            <Step kind="move" to={[0, 0]} />
            <Step kind="line" to={[42, 0]} />
          </Path>
        }
      >
        间接关系
      </LegendItem>
      <LegendItem
        sample={
          <Path
            id="reference-line"
            style={{ stroke: 'dodgerblue', strokeWidth: 2, lineCap: 'round', dashPattern: [1, 5] }}
          >
            <Step kind="move" to={[0, 0]} />
            <Step kind="line" to={[42, 0]} />
          </Path>
        }
      >
        参考关系
      </LegendItem>
    </Legend>
  </Layout>
);

export default Demo;
