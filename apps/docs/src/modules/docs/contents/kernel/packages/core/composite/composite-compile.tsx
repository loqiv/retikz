import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { FunctionBlock, TypeBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { compositeCompileI18n } from './composite-compile.i18n';

/** Composite 双向编译协议 Block 流程图的语言 */
export type CompositeCompileProps = { lang?: Lang };

/** 用 TypeBlock 与 FunctionBlock 展示 definition.layout 的双向协议上下文与返回联合 */
const CompositeCompile: FC<CompositeCompileProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeCompileI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={32} alignItems="start">
        <FlexLayoutItem>
          <FlexLayout direction="column" gap={12}>
            <FlexLayoutItem>
              <TypeBlock
                id="cc-res"
                size={{ x: { kind: 'fixed', value: 280 } }}
                name="TStructure"
                description={t.resDesc}
                hiddenSectionTitles
                attributes={[
                  { name: 'from', type: 'prepare(ir, ctx, memo?)' },
                  { name: 'handles', type: 'CompositeChildHandle' },
                  { name: 'data', type: 'readonly structure' },
                ]}
              />
            </FlexLayoutItem>
            <FlexLayoutItem>
              <TypeBlock
                id="cc-ctx"
                size={{ x: { kind: 'fixed', value: 280 } }}
                name="CompositeLayoutContext"
                description={t.ctxDesc}
                sectionTitles={{ attributes: 'Attributes (part)', methods: 'Methods (part)' }}
                attributes={[{ name: 'theme', type: 'CanonicalTheme' }]}
                methods={[
                  'tryMeasureChild(child, proposal, axis)',
                  'tryLayoutChild(child, proposal, env?)',
                  'measureTextBlock(input)',
                  'getOrCreateLayoutFact / getChildProjection',
                ]}
              />
            </FlexLayoutItem>
          </FlexLayout>
        </FlexLayoutItem>

        <FlexLayoutItem>
          <FlexLayout direction="column" gap={14}>
            <FlexLayoutItem>
              <FunctionBlock
                id="fn-compile-comp"
                size={{ x: { kind: 'fixed', value: 300 } }}
                name="definition.layout"
                description={t.ccDesc}
                sectionFieldDirections={{ body: 'column' }}
                params={[
                  { id: 'cc-ir-in', name: 'structure', type: 'TStructure' },
                  { name: 'request', type: 'CompositeLayoutRequest' },
                  { id: 'cc-ctx-in', name: 'context', type: 'CompositeLayoutContext' },
                ]}
                body={[...t.ccBody]}
                returns="CompositeLayoutResult"
              />
            </FlexLayoutItem>
            <FlexLayoutItem>
              <TypeBlock
                id="cc-out"
                size={{ x: { kind: 'fixed', value: 300 } }}
                name="CompositeLayoutResult"
                description={t.outDesc}
                hiddenSectionTitles
                attributes={['{ kind: contribution, contribution }', '| { kind: layout, layout }']}
              />
            </FlexLayoutItem>
          </FlexLayout>
        </FlexLayoutItem>

        <FlexLayoutItem>
          <FlexLayout direction="column" gap={12}>
            <FlexLayoutItem>
              <FunctionBlock
                id="fn-measure"
                size={{ x: { kind: 'fixed', value: 280 } }}
                name="context.tryMeasureChild"
                description={t.measureDesc}
                hiddenSectionTitles={true}
                sectionFieldDirections={{ body: 'column' }}
                params={[{ name: 'args', type: 'child / proposal / axis' }]}
                body={[...t.measureBody]}
              />
            </FlexLayoutItem>
            <FlexLayoutItem>
              <FunctionBlock
                id="fn-layout"
                size={{ x: { kind: 'fixed', value: 280 } }}
                name="context.tryLayoutChild"
                description={t.layoutDesc}
                hiddenSectionTitles={true}
                sectionFieldDirections={{ body: 'column' }}
                params={[{ name: 'args', type: 'child / proposal' }]}
                body={[...t.layoutBody]}
              />
            </FlexLayoutItem>
            <FlexLayoutItem>
              <FunctionBlock
                id="fn-place"
                size={{ x: { kind: 'fixed', value: 280 } }}
                name="compose → placeChild"
                description={t.placeDesc}
                hiddenSectionTitles={true}
                sectionFieldDirections={{ body: 'column' }}
                params={[{ name: 'layout', type: 'LayoutChildHandle' }]}
                body={[...t.placeBody]}
              />
            </FlexLayoutItem>
          </FlexLayout>
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[{ id: 'cc-res', anchor: 'right' }, '-|-', { id: 'cc-ir-in', anchor: 'in' }]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
      <Draw
        way={[{ id: 'cc-ctx', anchor: 'right' }, '-|-', { id: 'cc-ctx-in', anchor: 'in' }]}
        arrow="->"
        style={{ stroke: 'gray', dashPattern: [5, 3] }}
      />
      <Draw
        way={[{ id: 'cc-measure', anchor: 'out' }, '-|-', { id: 'fn-measure', anchor: 'left' }]}
        arrow="->"
        style={{ stroke: 'gray', dashPattern: [5, 3] }}
      />
      <Draw
        way={[{ id: 'cc-layout', anchor: 'out' }, '-|-', { id: 'fn-layout', anchor: 'left' }]}
        arrow="->"
        style={{ stroke: 'gray', dashPattern: [5, 3] }}
      />
      <Draw
        way={[{ id: 'cc-place', anchor: 'out' }, '-|-', { id: 'fn-place', anchor: 'left' }]}
        arrow="->"
        style={{ stroke: 'gray', dashPattern: [5, 3] }}
      />
      <Draw
        way={[
          { id: 'fn-compile-comp', anchor: 'bottom' },
          { id: 'cc-out', anchor: 'top' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default CompositeCompile;
