import { layoutGuides } from '@retikz/layout';
import { TrackLayout, TrackLayoutItem, TrackLayoutSlot } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { createLayoutPreviewSource } from '@/modules/docs/preview';

import { trackSlotsI18n } from './track-slots.i18n';

export type TrackSlotsProps = { lang?: Lang };

/** 展示三槽轨道定义、显式空槽占位与单槽水平对齐覆写 */
const renderPreview = (lang: Lang = 'zh') => {
  const text = trackSlotsI18n[lang];

  return (
    <Layout viewBox={{ x: -20, y: -20, width: 520, height: 176 }}>
      <TrackLayout
        guides={layoutGuides}
        size={{ x: { kind: 'fixed', value: 480 }, y: { kind: 'content' } }}
        padding={14}
        slotGap={12}
        gap={{ row: 10, column: 0 }}
        alignItems="center"
        tracks={[
          { size: { kind: 'content', mode: 'natural' }, justify: 'start' },
          { size: { kind: 'fixed', value: 76 }, justify: 'center' },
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
          <TrackLayoutSlot justify="end">
            <Node text={text.typeC} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutSlot>
          <Node text={text.descC} style={{ stroke: 'none', fill: 'none' }} />
        </TrackLayoutItem>
      </TrackLayout>
    </Layout>
  );
};

export const previewSource = createLayoutPreviewSource(lang => renderPreview(lang));

const Example: FC<TrackSlotsProps> = props => renderPreview(props.lang);

export default Example;
