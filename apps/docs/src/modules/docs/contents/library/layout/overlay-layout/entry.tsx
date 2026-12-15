import { layoutGuides } from '@retikz/layout';
import { OverlayLayout, OverlayLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { createLayoutPreviewSource } from '@/modules/docs/preview';

import { entryI18n } from './entry.i18n';

export type EntryProps = { lang?: Lang };

/** 展示自适应内容卡片与右上角对齐叠加的前景徽标 */
const renderPreview = (lang: Lang = 'zh') => {
  const text = entryI18n[lang];

  return (
    <Layout viewBox={{ x: -20, y: -20, width: 320, height: 168 }}>
      <OverlayLayout guides={layoutGuides} padding={20}>
        <OverlayLayoutItem itemKey="card" zIndex={0}>
          <Node
            text={text.card}
            layout={{ minimumSize: { width: 240, height: 88 } }}
            style={{ stroke: 'gray', fill: 'none' }}
          />
        </OverlayLayoutItem>
        <OverlayLayoutItem
          itemKey="badge"
          justifySelf="end"
          alignSelf="start"
          offset={{ x: 18, y: -18 }}
          sizeParticipation="exclude"
          zIndex={1}
        >
          <Node
            text="3"
            shape="circle"
            layout={{ minimumSize: 36 }}
            style={{ stroke: 'dodgerblue', fill: 'dodgerblue', textColor: 'contrast' }}
          />
        </OverlayLayoutItem>
      </OverlayLayout>
    </Layout>
  );
};

export const previewSource = createLayoutPreviewSource(lang => renderPreview(lang));

const Example: FC<EntryProps> = props => renderPreview(props.lang);

export default Example;
