import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { FunctionBlock, TypeBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { canonicalBindingBlockI18n } from './canonical-binding-block.i18n';

/** 规范输入绑定解析图的语言参数 */
export type CanonicalBindingBlockProps = Readonly<{ lang?: Lang }>;

/** 用 FunctionBlock 与 TypeBlock 展示 resolveCanonicalDataInput 如何校验 result/source 绑定并剥离上游 Symbol */
const CanonicalBindingBlock: FC<CanonicalBindingBlockProps> = props => {
  const { lang = 'zh' } = props;
  const t = canonicalBindingBlockI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={92} alignItems="start">
        <FlexLayoutItem>
          <FunctionBlock
            id="fn-canonical-input"
            size={{ x: { kind: 'fixed', value: 300 } }}
            name="resolveCanonicalDataInput"
            description={t.fnDesc}
            sectionTitles={{ params: 'Params', body: t.bodyTitle }}
            sectionFootnotes={{ body: t.bodyFoot }}
            params={[
              { name: 'binding', type: 'result | source Binding' },
              { name: 'model?', type: 'IRDataModel' },
            ]}
            returns={{ id: 'ret-stage-in', text: 'InputDataTransformStage<TSource>' }}
            body={[t.sFormat, t.sSource, t.sResult]}
          />
        </FlexLayoutItem>

        <FlexLayoutItem>
          <TypeBlock
            id="type-stage-input"
            size={{ x: { kind: 'fixed', value: 290 } }}
            name="InputDataTransformStage"
            description={t.outDesc}
            hiddenSectionTitles={true}
            sectionFieldDirections={{ attributes: 'column' }}
            attributes={[
              { name: "kind: 'source'", type: t.outSource },
              { name: "kind: 'result'", type: t.outResult },
            ]}
          />
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[
          { id: 'ret-stage-in', anchor: 'out' },
          { label: { text: t.edgeNorm, position: 'midway', side: 'center', textColor: 'gray', font: { size: 12 } } },
          '-|-',
          { id: 'type-stage-input', anchor: 'left' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default CanonicalBindingBlock;
