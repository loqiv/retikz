import { Draw, Layout } from '@retikz/react';
import { Array, Map } from '@retikz/standard-react/collection';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { naturalTokenCollectionI18n } from './natural-token-collection.i18n';

/** 自然序分词缓存快照的语言参数 */
export type NaturalTokenCollectionProps = Readonly<{ lang?: Lang }>;

/** 用 Map 与 Array 真实数据结构展示 naturalAscending 预计算分词与任意精度数字段比较 */
const NaturalTokenCollection: FC<NaturalTokenCollectionProps> = props => {
  const { lang = 'zh' } = props;
  const t = naturalTokenCollectionI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <Map
        position={[20, 36]}
        label={{ text: t.cache, position: 'bottom', opacity: 0.8, font: { size: 12 } }}
        entries={[
          {
            key: { id: 'k-a', content: "'item10'", style: { fill: 'darkorange' } },
            value: { id: 'v-a', content: 'Token[]', style: { fill: 'darkorange' } },
          },
          {
            key: { id: 'k-b', content: "'item02'", style: { fill: 'dodgerblue' } },
            value: { id: 'v-b', content: 'Token[]', style: { fill: 'dodgerblue' } },
          },
        ]}
        defaultCell={{
          style: { font: { size: 13 }, textColor: 'currentColor' },
          layout: { height: 34, padding: 0 },
          key: { layout: { width: 92 } },
          value: { layout: { width: 100 } },
        }}
      />

      <Array
        position={[300, 20]}
        label={{ text: t.tokA, position: 'top', opacity: 0.8, font: { size: 12 } }}
        items={[
          { id: 'a-0', content: 'text: "item"' },
          { id: 'a-1', content: 'num: "10"', style: { fill: 'darkorange' } },
        ]}
        defaultCell={{
          style: { font: { size: 13 }, textColor: 'currentColor' },
          layout: { width: 112, height: 34, padding: 0 },
        }}
      />

      <Array
        position={[300, 96]}
        label={{ text: t.tokB, position: 'bottom', opacity: 0.8, font: { size: 12 } }}
        items={[
          { id: 'b-0', content: 'text: "item"' },
          { id: 'b-1', content: 'num: "2"', style: { fill: 'dodgerblue' } },
        ]}
        defaultCell={{
          style: { font: { size: 13 }, textColor: 'currentColor' },
          layout: { width: 112, height: 34, padding: 0 },
        }}
      />

      <Draw way={['v-a.right', '-|-', 'a-0.left']} arrow="->" style={{ stroke: 'gray' }} />
      <Draw way={['v-b.right', '-|-', 'b-0.left']} arrow="->" style={{ stroke: 'gray' }} />
      <Draw
        way={[
          'a-1.bottom',
          { label: { text: t.cmp, side: 'right', textColor: 'gray', font: { size: 12 } } },
          { verticalTo: 'b-1.top' },
        ]}
        arrow="<->"
        style={{ stroke: 'gray', dashPattern: [4, 3] }}
      />
    </Layout>
  );
};

export default NaturalTokenCollection;
