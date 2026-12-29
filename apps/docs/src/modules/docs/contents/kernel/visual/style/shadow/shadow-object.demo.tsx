import { Layout, Node, Path, Step } from '@retikz/react';
import type { FC } from 'react';

/**
 * 自定义阴影对象写法
 * @description 左：自定义蓝色偏移投影作用于 Node；
 *   右：显式 offsetX / offsetY / blur / color 作用于 Path 主路径。
 */
const Demo: FC = () => (
  <Layout>
    {/* 自定义蓝色偏移与透明度投影 */}
    <Node
      position={[-110, 0]}
      shape="circle"
      style={{ fill: 'white', shadow: { offsetX: 0, offsetY: 3, blur: 6, color: '#3b82f6', opacity: 0.6 } }}
      layout={{ padding: 16 }}
    />

    {/* 完整显式 offsetX / offsetY / blur / color */}
    <Path
      style={{
        stroke: 'steelblue',
        strokeWidth: 4,
        shadow: { offsetX: 2, offsetY: 2, blur: 3, color: 'rgba(0,0,0,0.4)' },
      }}
    >
      <Step kind="move" to={[60, -30]} />
      <Step kind="line" to={[140, -30]} />
      <Step kind="line" to={[140, 40]} />
      <Step kind="line" to={[60, 40]} />
    </Path>
  </Layout>
);

export default Demo;
