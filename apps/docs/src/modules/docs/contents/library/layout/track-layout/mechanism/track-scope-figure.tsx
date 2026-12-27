import { Draw, Layout, Node } from '@retikz/react';
import { Rectangle } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { trackScopeFigureI18n } from './track-scope-figure.i18n';

/** TrackLayout 轨道作用域对比示意图的语言参数 */
export type TrackScopeFigureProps = Readonly<{ lang?: Lang }>;

const X0 = 104;
const SHORT_W = 64;
const LONG_W = 148;
const SLOT_GAP = 10;
const VAL_W = 68;
const COL_GAP = 24;

// uniform 水平坐标（两列槽 0 均为 148）
const U_C0_S0_END = X0 + LONG_W; // 252
const U_C0_S1_START = U_C0_S0_END + SLOT_GAP; // 262
const U_C0_END = U_C0_S1_START + VAL_W; // 330
const U_C1_START = U_C0_END + COL_GAP; // 354
const U_C1_S0_END = U_C1_START + LONG_W; // 502
const U_C1_S1_START = U_C1_S0_END + SLOT_GAP; // 512
const U_C1_END = U_C1_S1_START + VAL_W; // 580

// per-line 水平坐标（列 0 槽 0 收敛为 64，列 1 槽 0 保持 148）
const P_C0_S0_END = X0 + SHORT_W; // 168
const P_C0_S1_START = P_C0_S0_END + SLOT_GAP; // 178
const P_C0_END = P_C0_S1_START + VAL_W; // 246
const P_C1_START = P_C0_END + COL_GAP; // 270
const P_C1_S0_END = P_C1_START + LONG_W; // 418
const P_C1_S1_START = P_C1_S0_END + SLOT_GAP; // 428
const P_C1_END = P_C1_S1_START + VAL_W; // 496

// 纵向布局坐标
const TOP_RULER_Y = 26;
const U_TRACK_Y = 38;
const TRACK_H = 72;
const ROW_H = 26;
const U_ROW0_Y = 44;
const U_ROW1_Y = 78;

const MID_RULER_Y = 152;
const P_TRACK_Y = 164;
const P_ROW0_Y = 170;
const P_ROW1_Y = 204;

const BOTTOM_RULER_Y = 252;
const NOTE_Y = 290;

/** 同尺度对比纵向折列下 uniform 全局同步与 per-line 按列独立求解槽宽的几何差异 */
const TrackScopeFigure: FC<TrackScopeFigureProps> = props => {
  const { lang = 'zh' } = props;
  const t = trackScopeFigureI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 616, height: 308 }} style={{ maxWidth: '100%', height: 'auto' }}>
      {/* uniform 顶部标尺 */}
      <Draw
        way={[
          [X0, TOP_RULER_Y],
          [U_C0_S0_END, TOP_RULER_Y],
        ]}
        arrow="<->"
        style={{ stroke: 'dodgerblue' }}
      />
      <Node
        position={[X0 + LONG_W / 2, TOP_RULER_Y - 12]}
        text={t.slot0Wide}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'dodgerblue' }}
      />

      <Draw
        way={[
          [U_C0_S1_START, TOP_RULER_Y],
          [U_C0_END, TOP_RULER_Y],
        ]}
        arrow="<->"
        style={{ stroke: 'gray' }}
      />
      <Node
        position={[U_C0_S1_START + VAL_W / 2, TOP_RULER_Y - 12]}
        text={t.slot1Dim}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      <Draw
        way={[
          [U_C1_START, TOP_RULER_Y],
          [U_C1_S0_END, TOP_RULER_Y],
        ]}
        arrow="<->"
        style={{ stroke: 'darkorange' }}
      />
      <Node
        position={[U_C1_START + LONG_W / 2, TOP_RULER_Y - 12]}
        text={t.slot0Wide}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'darkorange' }}
      />

      <Draw
        way={[
          [U_C1_S1_START, TOP_RULER_Y],
          [U_C1_END, TOP_RULER_Y],
        ]}
        arrow="<->"
        style={{ stroke: 'gray' }}
      />
      <Node
        position={[U_C1_S1_START + VAL_W / 2, TOP_RULER_Y - 12]}
        text={t.slot1Dim}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 左侧模式标签：uniform */}
      <Node
        position={[48, U_TRACK_Y + 26]}
        text={t.uniformTitle}
        style={{ stroke: 'none', fill: 'none', font: { size: 13 } }}
      />
      <Node
        position={[48, U_TRACK_Y + 46]}
        text={t.uniformSub}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* uniform：列 0 槽轨道（被列 1 长标签撑宽到 148） */}
      <Rectangle
        corner1={[X0, U_TRACK_Y]}
        width={LONG_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.06)', dashPattern: [4, 3] }}
      />
      {/* uniform 列 0 槽 0 同步多出的空白带 */}
      <Rectangle
        corner1={[P_C0_S0_END, U_TRACK_Y + 2]}
        width={LONG_W - SHORT_W - 2}
        height={TRACK_H - 4}
        style={{ stroke: 'none', fill: 'rgba(128, 128, 128, 0.11)' }}
      />
      <Node
        position={[P_C0_S0_END + (LONG_W - SHORT_W) / 2, U_TRACK_Y + TRACK_H / 2]}
        text={t.syncExtra}
        style={{ stroke: 'none', fill: 'none', font: { size: 10 }, textColor: 'gray' }}
      />
      <Rectangle
        corner1={[U_C0_S1_START, U_TRACK_Y]}
        width={VAL_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.06)', dashPattern: [4, 3] }}
      />
      <Node
        position={[X0 + SHORT_W / 2, U_ROW0_Y + ROW_H / 2]}
        text={t.itemAKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: SHORT_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[U_C0_S1_START + VAL_W / 2, U_ROW0_Y + ROW_H / 2]}
        text={t.itemAVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'none', font: { size: 11 } }}
      />
      <Node
        position={[X0 + SHORT_W / 2, U_ROW1_Y + ROW_H / 2]}
        text={t.itemBKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: SHORT_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[U_C0_S1_START + VAL_W / 2, U_ROW1_Y + ROW_H / 2]}
        text={t.itemBVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'none', font: { size: 11 } }}
      />

      {/* uniform：列 1 槽轨道 */}
      <Rectangle
        corner1={[U_C1_START, U_TRACK_Y]}
        width={LONG_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.06)', dashPattern: [4, 3] }}
      />
      <Rectangle
        corner1={[U_C1_S1_START, U_TRACK_Y]}
        width={VAL_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.06)', dashPattern: [4, 3] }}
      />
      <Node
        position={[U_C1_START + LONG_W / 2, U_ROW0_Y + ROW_H / 2]}
        text={t.itemCKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: LONG_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[U_C1_S1_START + VAL_W / 2, U_ROW0_Y + ROW_H / 2]}
        text={t.itemCVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'none', font: { size: 11 } }}
      />
      <Node
        position={[U_C1_START + SHORT_W / 2, U_ROW1_Y + ROW_H / 2]}
        text={t.itemDKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: SHORT_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[U_C1_S1_START + VAL_W / 2, U_ROW1_Y + ROW_H / 2]}
        text={t.itemDVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'none', font: { size: 11 } }}
      />

      {/* per-line 中间标尺 */}
      <Draw
        way={[
          [X0, MID_RULER_Y],
          [P_C0_S0_END, MID_RULER_Y],
        ]}
        arrow="<->"
        style={{ stroke: 'dodgerblue' }}
      />
      <Node
        position={[X0 + SHORT_W / 2, MID_RULER_Y - 12]}
        text={t.slot0Narrow}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'dodgerblue' }}
      />

      <Draw
        way={[
          [P_C1_START, MID_RULER_Y],
          [P_C1_S0_END, MID_RULER_Y],
        ]}
        arrow="<->"
        style={{ stroke: 'darkorange' }}
      />
      <Node
        position={[P_C1_START + LONG_W / 2, MID_RULER_Y - 12]}
        text={t.slot0Wide}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'darkorange' }}
      />

      {/* 左侧模式标签：per-line */}
      <Node
        position={[48, P_TRACK_Y + 26]}
        text={t.perLineTitle}
        style={{ stroke: 'none', fill: 'none', font: { size: 13 } }}
      />
      <Node
        position={[48, P_TRACK_Y + 46]}
        text={t.perLineSub}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* per-line：列 0 槽轨道（槽 0 紧贴自身内容 64） */}
      <Rectangle
        corner1={[X0, P_TRACK_Y]}
        width={SHORT_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.06)', dashPattern: [4, 3] }}
      />
      <Rectangle
        corner1={[P_C0_S1_START, P_TRACK_Y]}
        width={VAL_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.06)', dashPattern: [4, 3] }}
      />
      <Node
        position={[X0 + SHORT_W / 2, P_ROW0_Y + ROW_H / 2]}
        text={t.itemAKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: SHORT_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[P_C0_S1_START + VAL_W / 2, P_ROW0_Y + ROW_H / 2]}
        text={t.itemAVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'none', font: { size: 11 } }}
      />
      <Node
        position={[X0 + SHORT_W / 2, P_ROW1_Y + ROW_H / 2]}
        text={t.itemBKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: SHORT_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'rgba(30, 144, 255, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[P_C0_S1_START + VAL_W / 2, P_ROW1_Y + ROW_H / 2]}
        text={t.itemBVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'dodgerblue', fill: 'none', font: { size: 11 } }}
      />

      {/* per-line：列 1 槽轨道（槽 0 保持 148，列内依然对齐） */}
      <Rectangle
        corner1={[P_C1_START, P_TRACK_Y]}
        width={LONG_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.06)', dashPattern: [4, 3] }}
      />
      <Rectangle
        corner1={[P_C1_S1_START, P_TRACK_Y]}
        width={VAL_W}
        height={TRACK_H}
        cornerRadius={5}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.06)', dashPattern: [4, 3] }}
      />
      <Node
        position={[P_C1_START + LONG_W / 2, P_ROW0_Y + ROW_H / 2]}
        text={t.itemCKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: LONG_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[P_C1_S1_START + VAL_W / 2, P_ROW0_Y + ROW_H / 2]}
        text={t.itemCVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'none', font: { size: 11 } }}
      />
      <Node
        position={[P_C1_START + SHORT_W / 2, P_ROW1_Y + ROW_H / 2]}
        text={t.itemDKey}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: SHORT_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'rgba(255, 140, 0, 0.14)', font: { size: 11 } }}
      />
      <Node
        position={[P_C1_S1_START + VAL_W / 2, P_ROW1_Y + ROW_H / 2]}
        text={t.itemDVal}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        layout={{ minimumSize: { width: VAL_W - 6, height: ROW_H } }}
        style={{ stroke: 'darkorange', fill: 'none', font: { size: 11 } }}
      />

      {/* 右缘对照参考线（gray dotted）与总宽收窄标尺 */}
      <Draw
        way={[
          [U_C1_END, U_TRACK_Y + TRACK_H],
          [U_C1_END, BOTTOM_RULER_Y + 6],
        ]}
        style={{ stroke: 'rgba(128, 128, 128, 0.65)', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [P_C1_END, P_TRACK_Y + TRACK_H],
          [P_C1_END, BOTTOM_RULER_Y + 6],
        ]}
        style={{ stroke: 'rgba(128, 128, 128, 0.65)', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [P_C1_END, BOTTOM_RULER_Y],
          [U_C1_END, BOTTOM_RULER_Y],
        ]}
        arrow="<->"
        style={{ stroke: 'gray' }}
      />
      <Node
        position={[(P_C1_END + U_C1_END) / 2, BOTTOM_RULER_Y + 14]}
        text={t.savedWidth}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 底部精炼图注 */}
      <Node
        position={[308, NOTE_Y]}
        text={t.note}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'gray' }}
      />
    </Layout>
  );
};

export default TrackScopeFigure;
