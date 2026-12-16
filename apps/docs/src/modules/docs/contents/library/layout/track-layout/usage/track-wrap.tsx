import { layoutGuides } from '@retikz/layout';
import { TrackLayout, TrackLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { defineTrackPreview } from '../preview';
import { createPreviewControlContract, previewControlContract } from './track-wrap.controls';
import { trackWrapI18n } from './track-wrap.i18n';

export { createPreviewControlContract } from './track-wrap.controls';
export const previewControls = previewControlContract.controls;

const createPreview = (lang: Lang) =>
  defineTrackPreview(createPreviewControlContract(lang), values => {
    const text = trackWrapI18n[lang];
    const isVertical = values.direction === 'vertical';
    const isWrap = values.wrap === 'wrap';
    const rowGap = values.gap;
    const colGap = values.gap + 12;
    const padding = 12;
    const itemHeight = 36;
    const wideItemWidth = lang === 'en' ? 264 : 240;
    const narrowItemWidth = lang === 'en' ? 180 : 156;

    let viewBoxWidth: number;
    let viewBoxHeight: number;
    if (isVertical) {
      if (!isWrap) {
        viewBoxWidth = wideItemWidth + padding * 2 + 32;
        viewBoxHeight = Math.max(values.height, 6 * itemHeight + 5 * rowGap + padding * 2) + 32;
      } else {
        const itemsPerCol = Math.max(1, Math.floor((values.height - padding * 2 + rowGap) / (itemHeight + rowGap)));
        const colCount = Math.ceil(6 / itemsPerCol);
        const colsWidth =
          values.trackScope === 'uniform'
            ? colCount * wideItemWidth
            : wideItemWidth + Math.max(0, colCount - 1) * narrowItemWidth;
        viewBoxWidth = colsWidth + Math.max(0, colCount - 1) * colGap + padding * 2 + 32;
        viewBoxHeight = Math.max(values.height, itemHeight + padding * 2) + 32;
      }
    } else if (!isWrap) {
      const contentWidth =
        (values.trackScope === 'uniform' ? 6 * wideItemWidth : wideItemWidth + 5 * narrowItemWidth) +
        5 * colGap +
        padding * 2;
      viewBoxWidth = Math.max(values.width, contentWidth) + 32;
      viewBoxHeight = itemHeight + padding * 2 + 32;
    } else {
      const innerWidth = Math.max(wideItemWidth, values.width - padding * 2);
      const estRows =
        values.trackScope === 'uniform'
          ? Math.ceil(6 / Math.max(1, Math.floor((innerWidth + colGap) / (wideItemWidth + colGap))))
          : innerWidth < 360
            ? 5
            : innerWidth < 480
              ? 4
              : 3;
      viewBoxWidth = Math.max(values.width, wideItemWidth + padding * 2) + 32;
      viewBoxHeight = estRows * itemHeight + Math.max(0, estRows - 1) * rowGap + padding * 2 + 32;
    }

    return (
      <Layout viewBox={{ x: -16, y: -16, width: viewBoxWidth, height: viewBoxHeight }}>
        <TrackLayout
          guides={layoutGuides}
          size={
            isVertical
              ? { x: { kind: 'content' }, y: { kind: 'fixed', value: values.height } }
              : { x: { kind: 'fixed', value: values.width }, y: { kind: 'content' } }
          }
          padding={padding}
          direction={values.direction}
          wrap={values.wrap}
          trackScope={values.trackScope}
          slotGap={8}
          gap={{ row: rowGap, column: colGap }}
          alignItems="center"
          tracks={[
            { size: { kind: 'content', mode: 'natural' }, justify: 'start' },
            { size: { kind: 'content', mode: 'natural' }, justify: 'end' },
          ]}
        >
          <TrackLayoutItem itemKey="temp">
            <Node text={text.tempLabel} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.tempValue} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="humidity">
            <Node text={text.humidityLabel} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.humidityValue} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="wind">
            <Node text={text.windLabel} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.windValue} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="pressure">
            <Node text={text.pressureLabel} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.pressureValue} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="pm25">
            <Node text={text.pm25Label} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.pm25Value} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="uv">
            <Node text={text.uvLabel} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.uvValue} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
        </TrackLayout>
      </Layout>
    );
  });

const previews = { zh: createPreview('zh'), en: createPreview('en') };

export const previewSource: typeof previews.zh.source = {
  buildViews: context => previews[context.lang].source.buildViews!(context),
};

/** 示例语言 */
export type TrackWrapProps = { lang?: Lang };

/** 交互演示垂直折列、水平折行与 uniform / per-line 轨道作用域差异 */
const Demo: FC<TrackWrapProps> = props => {
  const { lang = 'zh' } = props;
  const Preview = previews[lang].Component;
  return <Preview />;
};

export default Demo;
