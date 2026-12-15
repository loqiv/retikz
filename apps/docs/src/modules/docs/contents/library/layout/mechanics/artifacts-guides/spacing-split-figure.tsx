import { Draw, Layout, Node } from '@retikz/react';
import { Rectangle } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { spacingSplitFigureI18n } from './spacing-split-figure.i18n';

/** 固定间距与剩余空间拆分示意图的语言参数 */
export type SpacingSplitFigureProps = Readonly<{ lang?: Lang }>;

/** 1.4× 视觉等比尺度：35 / 100 / 35 / 20 / 35 / 100 / 35 = 360 */
const X0 = 38;
const W_DIST = 49; // 35 * 1.4
const W_ITEM = 140; // 100 * 1.4
const W_GAP = 28; // 20 * 1.4

const X_A0 = X0 + W_DIST; // 87
const X_A1 = X_A0 + W_ITEM; // 227
const X_G0 = X_A1 + W_DIST; // 276
const X_G1 = X_G0 + W_GAP; // 304
const X_B0 = X_G1 + W_DIST; // 353
const X_B1 = X_B0 + W_ITEM; // 493
const X_END = X_B1 + W_DIST; // 542

const BOX_Y = 58;
const BOX_H = 52;

/** 展示 appendAxisSpacingSegments 如何把首尾空隙与相邻项空隙拆成居中的 gap 与两侧 distributed 片段 */
const SpacingSplitFigure: FC<SpacingSplitFigureProps> = props => {
  const { lang = 'zh' } = props;
  const t = spacingSplitFigureI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 580, height: 222 }} style={{ maxWidth: '100%', height: 'auto' }}>
      {/* 顶部内容区总宽标尺 */}
      <Draw
        way={[
          [X0, 28],
          [X_END, 28],
        ]}
        arrow="<->"
        style={{ stroke: 'gray' }}
      />
      <Node
        position={[(X0 + X_END) / 2, 14]}
        text={t.topRuler}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'gray' }}
      />

      {/* 首尾边界垂直参考线 */}
      {[X0, X_END].map(x => (
        <Draw
          key={x}
          way={[
            [x, 34],
            [x, BOX_Y + BOX_H + 8],
          ]}
          style={{ stroke: 'rgba(128, 128, 128, 0.5)', dashPattern: [1, 4], lineCap: 'round' }}
        />
      ))}

      {/* 4 段 distributed 片段（蓝色虚线框） */}
      {[X0, X_A1, X_G1, X_B1].map(x => (
        <Rectangle
          key={String(x)}
          corner1={[x, BOX_Y]}
          width={W_DIST}
          height={BOX_H}
          style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.08)', dashPattern: [4, 3] }}
        />
      ))}
      {[X0, X_A1, X_G1, X_B1].map(x => (
        <Node
          key={`lbl-${x}`}
          position={[x + W_DIST / 2, BOX_Y + BOX_H / 2]}
          text="35"
          style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'dodgerblue' }}
        />
      ))}

      {/* 居中固定 gap 片段（橙色实线框） */}
      <Rectangle
        corner1={[X_G0, BOX_Y]}
        width={W_GAP}
        height={BOX_H}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.16)' }}
      />
      <Node
        position={[X_G0 + W_GAP / 2, BOX_Y + BOX_H / 2]}
        text="20"
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'darkorange' }}
      />

      {/* 两个子项实体 */}
      <Rectangle
        corner1={[X_A0, BOX_Y]}
        width={W_ITEM}
        height={BOX_H}
        cornerRadius={4}
        style={{ stroke: 'currentColor', fill: 'rgba(128, 128, 128, 0.06)' }}
      />
      <Node
        position={[X_A0 + W_ITEM / 2, BOX_Y + BOX_H / 2]}
        text={t.itemA}
        style={{ stroke: 'none', fill: 'none', font: { size: 13 } }}
      />

      <Rectangle
        corner1={[X_B0, BOX_Y]}
        width={W_ITEM}
        height={BOX_H}
        cornerRadius={4}
        style={{ stroke: 'currentColor', fill: 'rgba(128, 128, 128, 0.06)' }}
      />
      <Node
        position={[X_B0 + W_ITEM / 2, BOX_Y + BOX_H / 2]}
        text={t.itemB}
        style={{ stroke: 'none', fill: 'none', font: { size: 13 } }}
      />

      {/* 相邻空隙拆分标尺 */}
      <Draw
        way={[
          [X_A1, 130],
          [X_B0, 130],
        ]}
        arrow="<->"
        style={{ stroke: 'gray' }}
      />
      <Node
        position={[(X_A1 + X_B0) / 2, 146]}
        text={t.intervalNote}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 底部图例与产物顺序说明 */}
      <Rectangle
        corner1={[114, 168]}
        width={14}
        height={12}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.16)' }}
      />
      <Node
        position={[204, 174]}
        text={t.legendGap}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'darkorange' }}
      />
      <Rectangle
        corner1={[300, 168]}
        width={14}
        height={12}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.08)', dashPattern: [3, 2] }}
      />
      <Node
        position={[414, 174]}
        text={t.legendDist}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'dodgerblue' }}
      />

      <Node
        position={[290, 202]}
        text={t.orderNote}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />
    </Layout>
  );
};

export default SpacingSplitFigure;
