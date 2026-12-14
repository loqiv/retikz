import { Draw, Layout, Node } from '@retikz/react';
import { Rectangle } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { sizingPolicyFigureI18n } from './sizing-policy-figure.i18n';

/** 容器双轴尺寸策略对照图的语言参数 */
export type SizingPolicyFigureProps = Readonly<{ lang?: Lang }>;

const X0 = 176;
const CONTENT_W = 120;
const FIXED_W = 180;
const PARENT_W = 240;

const X_CONTENT = X0 + CONTENT_W; // 296
const X_END = X0 + PARENT_W; // 416
const LEFT_X = 84;
const RIGHT_X = 554;

const ROW_H = 44;
const ROW0_Y = 68;
const ROW1_Y = 132;
const ROW2_Y = 196;

/** 在同一尺度下对照 content、fixed、fill 三种单轴尺寸策略在相同父提案与内容贡献下的求解结果 */
const SizingPolicyFigure: FC<SizingPolicyFigureProps> = props => {
  const { lang = 'zh' } = props;
  const t = sizingPolicyFigureI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 684, height: 292 }} style={{ maxWidth: '100%', height: 'auto' }}>
      {/* 三条贯穿全图的垂直参考线：起点 0 / 内容自然宽 120 / 父级上限 240 */}
      {[X0, X_CONTENT, X_END].map(x => (
        <Draw
          key={x}
          way={[
            [x, 54],
            [x, 252],
          ]}
          style={{ stroke: 'rgba(128, 128, 128, 0.55)', dashPattern: [1, 4], lineCap: 'round' }}
        />
      ))}

      {/* 顶部双标尺：父级有限空间 240 与内容自然宽 120 */}
      <Draw
        way={[
          [X0, 24],
          [X_END, 24],
        ]}
        arrow="<->"
        style={{ stroke: 'gray' }}
      />
      <Node
        position={[X0 + PARENT_W / 2, 12]}
        text={t.parentRuler}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'gray' }}
      />

      <Draw
        way={[
          [X0, 48],
          [X_CONTENT, 48],
        ]}
        arrow="<->"
        style={{ stroke: 'gray' }}
      />
      <Node
        position={[X0 + CONTENT_W / 2, 37]}
        text={t.contentRuler}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* Row 0：content（内容驱动） */}
      <Node
        position={[LEFT_X, ROW0_Y + 14]}
        text="kind: 'content'"
        style={{ stroke: 'none', fill: 'none', font: { size: 13 } }}
      />
      <Node
        position={[LEFT_X, ROW0_Y + 31]}
        text={t.contentSub}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />
      <Rectangle
        corner1={[X0, ROW0_Y]}
        width={PARENT_W}
        height={ROW_H}
        cornerRadius={4}
        style={{ stroke: 'rgba(128, 128, 128, 0.45)', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Rectangle
        corner1={[X0, ROW0_Y + 7]}
        width={CONTENT_W}
        height={ROW_H - 14}
        cornerRadius={3}
        style={{ stroke: 'gray', fill: 'rgba(128, 128, 128, 0.08)', dashPattern: [3, 2] }}
      />
      <Rectangle
        corner1={[X0, ROW0_Y]}
        width={CONTENT_W}
        height={ROW_H}
        cornerRadius={4}
        style={{ stroke: 'currentColor', fill: 'rgba(128, 128, 128, 0.06)' }}
      />
      <Node
        position={[X0 + CONTENT_W / 2, ROW0_Y + ROW_H / 2]}
        text="120"
        style={{ stroke: 'none', fill: 'none', font: { size: 13 } }}
      />
      <Node
        position={[RIGHT_X, ROW0_Y + 14]}
        text={t.contentRes}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 } }}
      />
      <Node
        position={[RIGHT_X, ROW0_Y + 31]}
        text={t.contentHint}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* Row 1：fixed（固定尺寸） */}
      <Node
        position={[LEFT_X, ROW1_Y + 14]}
        text="kind: 'fixed'"
        style={{ stroke: 'none', fill: 'none', font: { size: 13 }, textColor: 'darkorange' }}
      />
      <Node
        position={[LEFT_X, ROW1_Y + 31]}
        text={t.fixedSub}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />
      <Rectangle
        corner1={[X0, ROW1_Y]}
        width={PARENT_W}
        height={ROW_H}
        cornerRadius={4}
        style={{ stroke: 'rgba(128, 128, 128, 0.45)', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Rectangle
        corner1={[X0, ROW1_Y]}
        width={FIXED_W}
        height={ROW_H}
        cornerRadius={4}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.10)' }}
      />
      <Rectangle
        corner1={[X0, ROW1_Y + 7]}
        width={CONTENT_W}
        height={ROW_H - 14}
        cornerRadius={3}
        style={{ stroke: 'gray', fill: 'rgba(128, 128, 128, 0.08)', dashPattern: [3, 2] }}
      />
      <Node
        position={[X0 + CONTENT_W / 2, ROW1_Y + ROW_H / 2]}
        text="120"
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'gray' }}
      />
      <Node
        position={[X_CONTENT + (FIXED_W - CONTENT_W) / 2, ROW1_Y + ROW_H / 2]}
        text="→ 180"
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'darkorange' }}
      />
      <Node
        position={[RIGHT_X, ROW1_Y + 14]}
        text={t.fixedRes}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'darkorange' }}
      />
      <Node
        position={[RIGHT_X, ROW1_Y + 31]}
        text={t.fixedHint}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* Row 2：fill（填充父空间） */}
      <Node
        position={[LEFT_X, ROW2_Y + 14]}
        text="kind: 'fill'"
        style={{ stroke: 'none', fill: 'none', font: { size: 13 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[LEFT_X, ROW2_Y + 31]}
        text={t.fillSub}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />
      <Rectangle
        corner1={[X0, ROW2_Y]}
        width={PARENT_W}
        height={ROW_H}
        cornerRadius={4}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.10)' }}
      />
      <Rectangle
        corner1={[X0, ROW2_Y + 7]}
        width={CONTENT_W}
        height={ROW_H - 14}
        cornerRadius={3}
        style={{ stroke: 'gray', fill: 'rgba(128, 128, 128, 0.08)', dashPattern: [3, 2] }}
      />
      <Node
        position={[X0 + CONTENT_W / 2, ROW2_Y + ROW_H / 2]}
        text="120"
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'gray' }}
      />
      <Node
        position={[X_CONTENT + (PARENT_W - CONTENT_W) / 2, ROW2_Y + ROW_H / 2]}
        text="→ 240"
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[RIGHT_X, ROW2_Y + 14]}
        text={t.fillRes}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[RIGHT_X, ROW2_Y + 31]}
        text={t.fillHint}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 底部补充注记 */}
      <Node
        position={[342, 274]}
        text={t.note}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />
    </Layout>
  );
};

export default SizingPolicyFigure;
