import { Layout, Node } from '@retikz/react';
import { Legend, LegendRamp, LegendTick, LegendTitle } from '@retikz/standard-react/presentation';
import type { FC } from 'react';

/** 连续样本与归一化刻度 */
const Demo: FC = () => (
  <Layout>
    <Legend kind="ramp" direction="horizontal" padding={12} sampleGap={8}>
      <LegendTitle>温度</LegendTitle>
      <LegendRamp>
        <Node
          id="temperature-ramp"
          position={[0, 0]}
          text=""
          style={{
            stroke: 'lightgray',
            fill: {
              kind: 'linearGradient',
              angle: 0,
              stops: [
                { offset: 0, color: 'dodgerblue' },
                { offset: 0.5, color: 'gold' },
                { offset: 1, color: 'orangered' },
              ],
            },
          }}
          layout={{ minimumSize: { width: 160, height: 16 }, padding: 0 }}
        />
      </LegendRamp>
      <LegendTick offset={0}>低</LegendTick>
      <LegendTick offset={0.5}>中</LegendTick>
      <LegendTick offset={1}>高</LegendTick>
    </Legend>
  </Layout>
);

export default Demo;
