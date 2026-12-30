import { Draw, Layout, Node } from '@retikz/react';
import { Array, Map } from '@retikz/standard-react/collection';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { channelRegistryI18n } from './channel-registry.i18n';

/** 注册表结构图语言 */
export type ChannelRegistryProps = { lang?: Lang };
/** 纯通道注册表产出求值器与自描述图例形态；MarkLower 注册表统一消费并下沉到 Core IR */
const ChannelRegistry: FC<ChannelRegistryProps> = props => {
  const { lang = 'zh' } = props;
  const t = channelRegistryI18n[lang];
  const label = (text: string) => ({ text, position: 'top' as const, font: { size: 12 }, opacity: 0.8 });

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <Map
        position={[0, 26]}
        label={label(t.channelRegistry)}
        entries={[
          { key: { content: 'size' }, value: { id: 'size-index', content: 'bind → evaluate + descriptor' } },
          { key: { content: 'opacity' }, value: { id: 'opacity-index', content: 'bind → evaluate + descriptor' } },
        ]}
        defaultCell={{
          style: { font: { size: 13 } },
          layout: { height: 36, padding: 0 },
          key: { layout: { width: 84 } },
          value: { layout: { width: 240 } },
        }}
      />
      <Node
        id="size-legend"
        position={[560, 44]}
        text={t.sizeLegend}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        style={{ font: { size: 13 } }}
      />
      <Node
        id="opacity-legend"
        position={[560, 96]}
        text={t.opacityLegend}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        style={{ font: { size: 13 } }}
      />
      <Draw way={['size-index', { via: '-|-' }, 'size-legend']} arrow="->" />
      <Draw way={['opacity-index', { via: '-|-' }, 'opacity-legend']} arrow="->" />
      <Array
        position={[0, 206]}
        label={{ text: t.lowerRegistry, position: 'bottom', font: { size: 12 }, opacity: 0.8 }}
        items={[
          { id: 'lower-point', content: t.pointBuiltin, style: { fill: 'dodgerblue', opacity: { fill: 0.16 } } },
          { id: 'lower-custom', content: t.customLower, style: { fill: 'mediumseagreen', opacity: { fill: 0.18 } } },
          { id: 'lower-path', content: t.pathBuiltin, style: { fill: 'darkorange', opacity: { fill: 0.16 } } },
        ]}
        layout={{ direction: 'column', gap: 6 }}
        defaultCell={{ style: { font: { size: 13 } }, layout: { width: 324, height: 36, padding: 0 } }}
      />
      <Draw
        way={[
          [204, 98],
          [204, 206],
        ]}
        arrow="->"
        style={{ dashPattern: [4, 3], stroke: 'gray' }}
        label={{ text: t.evaluateFlow, position: 'midway', side: 'right', font: { size: 12 } }}
      />
      <Node
        id="point-target"
        position={[560, 224]}
        text={t.pointLower}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        style={{ font: { size: 13 }, stroke: 'dodgerblue' }}
      />
      <Node
        id="path-target"
        position={[560, 308]}
        text={t.pathLower}
        shape={{ type: 'rectangle', params: { cornerRadius: 4 } }}
        style={{ font: { size: 13 }, stroke: 'darkorange' }}
      />
      <Draw way={['lower-point', { via: '-|-' }, 'point-target']} arrow="->" />
      <Draw way={['lower-custom', { via: '-|-' }, 'point-target']} arrow="->" style={{ stroke: 'mediumseagreen' }} />
      <Draw way={['lower-custom', { via: '-|-' }, 'path-target']} arrow="->" style={{ stroke: 'mediumseagreen' }} />
      <Draw way={['lower-path', { via: '-|-' }, 'path-target']} arrow="->" />
    </Layout>
  );
};
export default ChannelRegistry;
