import { layoutGuides } from '@retikz/layout';
import { TrackLayout, TrackLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { createLayoutPreviewSource } from '@/modules/docs/preview';

import { entryI18n } from './entry.i18n';

export type EntryProps = { lang?: Lang };

/** 展示按最宽标签自动对齐左侧轨道、右侧轨道按份额填充的表单键值行 */
const renderPreview = (lang: Lang = 'zh') => {
  const text = entryI18n[lang];

  return (
    <Layout viewBox={{ x: -20, y: -20, width: 420, height: 184 }}>
      <TrackLayout
        guides={layoutGuides}
        size={{ x: { kind: 'fixed', value: 380 }, y: { kind: 'content' } }}
        padding={16}
        slotGap={16}
        gap={{ row: 10, column: 0 }}
        alignItems="center"
      >
        <TrackLayoutItem itemKey="host">
          <Node text={text.hostLabel} style={{ stroke: 'none', fill: 'none' }} />
          <Node
            text={text.hostValue}
            layout={{ minimumSize: { width: 120, height: 28 } }}
            style={{ stroke: 'dodgerblue', fill: 'none' }}
          />
        </TrackLayoutItem>
        <TrackLayoutItem itemKey="timeout">
          <Node text={text.timeoutLabel} style={{ stroke: 'none', fill: 'none' }} />
          <Node
            text={text.timeoutValue}
            layout={{ minimumSize: { width: 120, height: 28 } }}
            style={{ stroke: 'dodgerblue', fill: 'none' }}
          />
        </TrackLayoutItem>
        <TrackLayoutItem itemKey="region">
          <Node text={text.regionLabel} style={{ stroke: 'none', fill: 'none' }} />
          <Node
            text={text.regionValue}
            layout={{ minimumSize: { width: 120, height: 28 } }}
            style={{ stroke: 'dodgerblue', fill: 'none' }}
          />
        </TrackLayoutItem>
      </TrackLayout>
    </Layout>
  );
};

export const previewSource = createLayoutPreviewSource(lang => renderPreview(lang));

const Example: FC<EntryProps> = props => renderPreview(props.lang);

export default Example;
