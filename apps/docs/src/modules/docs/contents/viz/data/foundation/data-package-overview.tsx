import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Draw, Layout } from '@retikz/react';
import { ModuleBlock, PackageBlock } from '@retikz/standard-react/block';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { dataPackageOverviewI18n } from './data-package-overview.i18n';

/** `@retikz/data` 包结构总览图的语言参数 */
export type DataPackageOverviewProps = Readonly<{ lang?: Lang }>;

/** 用 PackageBlock 与 ModuleBlock 展示 @retikz/data 真实上游依赖与严格单向分层子域 */
const DataPackageOverview: FC<DataPackageOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = dataPackageOverviewI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <FlexLayout direction="row" gap={36} alignItems="start">
        <FlexLayoutItem>
          <FlexLayout direction="column" gap={12}>
            <FlexLayoutItem>
              <PackageBlock
                id="pkg-foundation"
                size={{ x: { kind: 'fixed', value: 230 } }}
                name="@retikz/foundation"
                description={t.fndDesc}
                exports={[
                  { id: 'fnd-error', name: 'Error', value: t.fndError },
                  { id: 'fnd-schema', name: 'Schema', value: t.fndSchema },
                  { id: 'fnd-col', name: 'Map', value: t.fndCol },
                ]}
              />
            </FlexLayoutItem>
            <FlexLayoutItem>
              <PackageBlock
                id="pkg-math"
                size={{ x: { kind: 'fixed', value: 230 } }}
                name="@retikz/math"
                description={t.mathDesc}
                exports={[{ id: 'math-finite', name: 'Guard', value: t.mathFinite }]}
              />
            </FlexLayoutItem>
          </FlexLayout>
        </FlexLayoutItem>

        <FlexLayoutItem>
          <PackageBlock
            id="pkg-data"
            size={{ x: { kind: 'fixed', value: 300 } }}
            name="@retikz/data"
            description={t.dataDesc}
            sectionOrder={['modules', 'exports', 'dependencies']}
            sectionTitles={{
              modules: t.modulesTitle,
              exports: t.exportsTitle,
              dependencies: t.depsTitle,
            }}
            modules={[
              { id: 'data-shared', name: '_shared / error', value: t.modShared },
              { id: 'data-model', name: 'model', value: t.modModel },
              { id: 'data-format-order', name: 'format / order', value: t.modFormatOrder },
              { id: 'data-scale-ops', name: 'scale / operators', value: t.modScaleOps },
              { id: 'data-provenance', name: 'provenance', value: t.modProvenance },
              { id: 'data-transform', name: 'transform', value: t.modTransform },
              { id: 'data-execution', name: 'execution', value: t.modExecution },
            ]}
            exports={[
              {
                name: 'Entry',
                value: 'IRData*, DataView, define*, resolve*, applyDataTransforms, createDataTransformExecutor',
                direction: 'column',
              },
            ]}
            dependencies={['@retikz/foundation', '@retikz/math', 'zod', 'd3-scale']}
          />
        </FlexLayoutItem>

        <FlexLayoutItem>
          <FlexLayout direction="column" gap={12}>
            <FlexLayoutItem>
              <ModuleBlock
                id="mod-base"
                size={{ x: { kind: 'fixed', value: 268 } }}
                name="_shared / error / model / format / order"
                description={t.baseDesc}
                hiddenSectionTitles={true}
                sectionFieldDirections={{ exports: 'column' }}
                exports={[
                  { name: 'Normalize', value: 'resolveFieldTypes, resolveFieldFormats, resolveDataRows' },
                  { name: 'Order', value: 'resolveCategoryDomain, compareRowsByFieldPath' },
                  { name: 'Registry', value: 'createDefinitionRegistryResolver, RetikzDataError' },
                ]}
              />
            </FlexLayoutItem>
            <FlexLayoutItem>
              <ModuleBlock
                id="mod-runtime"
                size={{ x: { kind: 'fixed', value: 268 } }}
                name="transform / execution"
                description={t.runtimeDesc}
                hiddenSectionTitles={true}
                sectionFieldDirections={{ exports: 'column' }}
                exports={[
                  { name: 'Static', value: 'resolveDataTransforms, collectDataTransformFields' },
                  { name: 'Execute', value: 'applyDataTransforms, createDataTransformExecutor' },
                ]}
              />
            </FlexLayoutItem>
          </FlexLayout>
        </FlexLayoutItem>
      </FlexLayout>

      <Draw
        way={[{ id: 'fnd-col', anchor: 'out' }, '-|-', { id: 'data-shared', anchor: 'in' }]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
      <Draw
        way={[{ id: 'math-finite', anchor: 'out' }, '-|-', { id: 'data-model', anchor: 'in' }]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
      <Draw
        way={[{ id: 'data-model', anchor: 'out' }, '-|-', { id: 'mod-base', anchor: 'left' }]}
        arrow="->"
        style={{ stroke: 'gray', dashPattern: [4, 3] }}
      />
      <Draw
        way={[{ id: 'data-execution', anchor: 'out' }, '-|-', { id: 'mod-runtime', anchor: 'left' }]}
        arrow="->"
        style={{ stroke: 'gray', dashPattern: [4, 3] }}
      />
    </Layout>
  );
};

export default DataPackageOverview;
