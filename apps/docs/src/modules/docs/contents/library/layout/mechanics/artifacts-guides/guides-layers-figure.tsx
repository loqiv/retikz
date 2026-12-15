import { createLayoutGuides } from '@retikz/layout';
import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { guidesLayersFigureI18n } from './guides-layers-figure.i18n';

/** 辅助框图层展示图的语言参数 */
export type GuidesLayersFigureProps = Readonly<{ lang?: Lang }>;

const layeredGuides = createLayoutGuides({
  defaultVisible: false,
  layers: {
    padding: { color: 'dodgerblue' },
    bounds: { color: 'dodgerblue' },
    margin: { color: 'darkviolet' },
    gap: { color: 'darkorange' },
    distributed: { color: 'gray' },
    slots: { color: 'gray' },
  },
});

/** 使用内置 createLayoutGuides 以不同颜色分别展示 padding、margin、gap 与 distributed 图层的视觉编码 */
const GuidesLayersFigure: FC<GuidesLayersFigureProps> = props => {
  const { lang = 'zh' } = props;
  const t = guidesLayersFigureI18n[lang];

  return (
    <Layout viewBox={{ x: -16, y: -16, width: 452, height: 100 }} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout
        size={{ x: { kind: 'fixed', value: 420 } }}
        padding={16}
        gap={12}
        justifyContent="space-between"
        alignItems="center"
        guides={layeredGuides}
      >
        <FlexLayoutItem>
          <Node text={t.itemA} />
        </FlexLayoutItem>
        <FlexLayoutItem margin={{ x: 8 }}>
          <Node text={t.itemB} />
        </FlexLayoutItem>
        <FlexLayoutItem>
          <Node text={t.itemC} />
        </FlexLayoutItem>
      </FlexLayout>
    </Layout>
  );
};

export default GuidesLayersFigure;
