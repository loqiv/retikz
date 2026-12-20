import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { FunctionBlock, TypeBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { coercionBoundaryI18n } from './coercion-boundary.i18n';

/** 按列预编译归一化与值域契约图的语言参数 */
export type CoercionBoundaryProps = Readonly<{ lang?: Lang }>;

/** 用 FunctionBlock 与 TypeBlock 展示 resolveDataRows 的预编译逻辑与 CanonicalFieldValue 值域 */
const CoercionBoundary: FC<CoercionBoundaryProps> = props => {
  const { lang = 'zh' } = props;
  const t = coercionBoundaryI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={40} alignItems="start">
        <FlexLayoutItem>
          <FunctionBlock
            id="fn-resolve-rows"
            size={{ x: { kind: 'fixed', value: 300 } }}
            name="resolveDataRows"
            description={t.desc}
            sectionTitles={{ params: 'Params (part)', body: t.bodyTitle }}
            sectionFootnotes={{ body: t.bodyFoot }}
            params={[
              { name: 'rows', type: 'Array<DataRecord>' },
              { name: 'fieldTypeMap', type: 'FieldMeasurementTypeMap' },
              { name: 'parsers?', type: 'Map<string, (raw: unknown) => CanonicalFieldValue>' },
            ]}
            returns={{ id: 'ret-rows', text: 'Array<DataRecord>' }}
            body={[
              { label: 'physicalFieldPathOf', value: t.stepMap, direction: 'column' },
              { label: 'prepareFieldReader', value: t.stepRead, direction: 'column' },
              { id: 'step-convert', label: 'convert(raw)', value: t.stepPick, direction: 'column' },
              t.stepWrite,
            ]}
          />
        </FlexLayoutItem>

        <FlexLayoutItem>
          <TypeBlock
            id="type-canonical"
            size={{ x: { kind: 'fixed', value: 290 } }}
            name="CanonicalFieldValue | undefined"
            description={t.outDesc}
            hiddenSectionTitles={true}
            sectionFieldDirections={{ attributes: 'column' }}
            attributes={[
              { id: 'val-cont', name: 'continuous', type: t.contVal },
              { id: 'val-temp', name: 'temporal', type: t.tempVal },
              { id: 'val-cat', name: 'categorical', type: t.catVal },
              { id: 'val-undef', name: 'missing / invalid', type: t.invalidVal },
            ]}
          />
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[{ id: 'step-convert', anchor: 'out' }, '-|-', { id: 'type-canonical', anchor: 'left' }]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default CoercionBoundary;
