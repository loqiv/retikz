import { layoutGuides } from '@retikz/layout';
import { TrackLayout, TrackLayoutItem, TrackLayoutSlot } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { defineTrackPreview } from '../preview';
import { createPreviewControlContract, previewControlContract } from './track-slots.controls';
import { trackSlotsI18n } from './track-slots.i18n';

export { createPreviewControlContract } from './track-slots.controls';
export const previewControls = previewControlContract.controls;

const createPreview = (lang: Lang) =>
  defineTrackPreview(createPreviewControlContract(lang), values => {
    const text = trackSlotsI18n[lang];
    const remainingWidth = values.width - 28 - 120 - values.middleTrackWidth - values.slotGap * 2;
    const viewBoxHeight = remainingWidth < 105 ? 328 : remainingWidth < 165 ? 276 : remainingWidth < 225 ? 236 : 204;

    return (
      <Layout viewBox={{ x: -16, y: -16, width: values.width + 32, height: viewBoxHeight }}>
        <TrackLayout
          guides={layoutGuides}
          size={{ x: { kind: 'fixed', value: values.width }, y: { kind: 'content' } }}
          padding={14}
          slotGap={values.slotGap}
          gap={{ row: 10, column: 0 }}
          alignItems="center"
          tracks={[
            { size: { kind: 'content', mode: 'natural' }, justify: 'start' },
            { size: { kind: 'fixed', value: values.middleTrackWidth }, justify: values.middleJustify },
            { size: { kind: 'fraction', factor: 1 }, justify: 'start' },
          ]}
        >
          <TrackLayoutItem itemKey="timeout">
            <Node text={text.name} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.typeA} style={{ stroke: 'dodgerblue', fill: 'none' }} />
            <Node text={text.descA} style={{ stroke: 'none', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="retry">
            <Node text={text.nameB} style={{ stroke: 'gray', fill: 'none' }} />
            <TrackLayoutSlot />
            <Node text={text.descB} style={{ stroke: 'none', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="endpoint">
            <Node text={text.nameC} style={{ stroke: 'gray', fill: 'none' }} />
            <TrackLayoutSlot
              {...(values.slotOverrideJustify === 'inherit' ? {} : { justify: values.slotOverrideJustify })}
            >
              <Node text={text.typeC} style={{ stroke: 'dodgerblue', fill: 'none' }} />
            </TrackLayoutSlot>
            <Node text={text.descC} style={{ stroke: 'none', fill: 'none' }} />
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
export type TrackSlotsProps = { lang?: Lang };

/** 展示三槽轨道定义、显式空槽占位与单槽水平对齐覆写 */
const Demo: FC<TrackSlotsProps> = props => {
  const { lang = 'zh' } = props;
  const Preview = previews[lang].Component;
  return <Preview />;
};

export default Demo;
