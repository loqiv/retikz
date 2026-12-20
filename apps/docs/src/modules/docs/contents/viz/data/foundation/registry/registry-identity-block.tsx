import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { FunctionBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { registryIdentityBlockI18n } from './registry-identity-block.i18n';

/** 注册表工厂与身份校验契约图的语言参数 */
export type RegistryIdentityBlockProps = Readonly<{ lang?: Lang }>;

/** 用 FunctionBlock 展示定义注册表缓存复用与实现注册表的对象引用一致校验 */
const RegistryIdentityBlock: FC<RegistryIdentityBlockProps> = props => {
  const { lang = 'zh' } = props;
  const t = registryIdentityBlockI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={96} alignItems="start">
        <FlexLayoutItem>
          <FunctionBlock
            id="fn-def-resolver"
            size={{ x: { kind: 'fixed', value: 290 } }}
            name="resolve*Registry"
            description={t.defDesc}
            sectionTitles={{ params: 'Params', body: t.defBodyTitle }}
            sectionFootnotes={{ body: t.defFoot }}
            params={[{ name: 'custom?', type: 'ReadonlyArray<TDefinition>' }]}
            returns={{ id: 'ret-def-map', text: 'ReadonlyMap<string, TDefinition>' }}
            body={[t.defStepCache, t.defStepDup, t.defStepFreeze]}
          />
        </FlexLayoutItem>

        <FlexLayoutItem>
          <FunctionBlock
            id="fn-impl-registry"
            size={{ x: { kind: 'fixed', value: 290 } }}
            name="buildImplementationRegistry"
            description={t.implDesc}
            sectionTitles={{ params: 'Params (part)', body: t.implBodyTitle }}
            params={[
              { id: 'param-defs', name: 'definitions', type: 'ReadonlyMap<string, TDefinition>' },
              { name: 'implementations', type: 'ReadonlyArray<TImplementation>' },
            ]}
            returns={{ text: 'ReadonlyMap<string, TImplementation>' }}
            body={[
              { id: 'step-identity', label: 'identity', value: t.implStepRef, direction: 'column' },
              t.implStepDup,
            ]}
          />
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[
          { id: 'ret-def-map', anchor: 'out' },
          {
            label: { text: t.edgeIdentity, position: 'midway', side: 'center', textColor: 'gray', font: { size: 12 } },
          },
          '-|-',
          { id: 'param-defs', anchor: 'in' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default RegistryIdentityBlock;
