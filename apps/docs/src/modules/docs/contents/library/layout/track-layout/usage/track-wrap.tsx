import { layoutGuides } from '@retikz/layout';
import { FlexLayout, FlexLayoutItem, TrackLayout, TrackLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { createLayoutPreviewSource } from '@/modules/docs/preview';

import { trackWrapI18n } from './track-wrap.i18n';

export type TrackWrapProps = { lang?: Lang };

/** 对比垂直折列时 uniform 与 per-line 对各列轨道宽度的不同影响 */
const renderPreview = (lang: Lang = 'zh') => {
  const text = trackWrapI18n[lang];

  const renderColumnCase = (title: string, trackScope: 'uniform' | 'per-line') => (
    <FlexLayout direction="column" gap={8} alignItems="start">
      <FlexLayoutItem>
        <Node text={title} style={{ stroke: 'none', fill: 'none' }} />
      </FlexLayoutItem>
      <FlexLayoutItem>
        <TrackLayout
          guides={layoutGuides}
          size={{ x: { kind: 'content' }, y: { kind: 'fixed', value: 84 } }}
          padding={10}
          direction="vertical"
          wrap="wrap"
          trackScope={trackScope}
          slotGap={10}
          gap={{ row: 8, column: 20 }}
          alignItems="center"
          tracks={[
            { kind: 'content', mode: 'natural' },
            { kind: 'content', mode: 'natural' },
          ]}
        >
          <TrackLayoutItem itemKey="a">
            <Node text={text.shortA} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.val} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="b">
            <Node text={text.shortB} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.val} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="c">
            <Node text={text.longC} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.val} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
          <TrackLayoutItem itemKey="d">
            <Node text={text.shortD} style={{ stroke: 'gray', fill: 'none' }} />
            <Node text={text.val} style={{ stroke: 'dodgerblue', fill: 'none' }} />
          </TrackLayoutItem>
        </TrackLayout>
      </FlexLayoutItem>
    </FlexLayout>
  );

  return (
    <Layout viewBox={{ x: -16, y: -16, width: 460, height: 272 }}>
      <FlexLayout direction="column" gap={18} alignItems="start">
        <FlexLayoutItem>{renderColumnCase(text.uniformTitle, 'uniform')}</FlexLayoutItem>
        <FlexLayoutItem>{renderColumnCase(text.perLineTitle, 'per-line')}</FlexLayoutItem>
      </FlexLayout>
    </Layout>
  );
};

export const previewSource = createLayoutPreviewSource(lang => renderPreview(lang));

const Example: FC<TrackWrapProps> = props => renderPreview(props.lang);

export default Example;
