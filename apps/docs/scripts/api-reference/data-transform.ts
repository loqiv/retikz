import { mkdirSync } from 'node:fs';
import path from 'node:path';

import * as schemas from '@retikz/data';

import { readSchemaDescriptions } from '../schema-reference/descriptions';
import { assertDataTransformApiReferenceTranslated, translateDataTransformApiReference } from './data-transform.en';
import { writeReferenceFile } from './merged-reference';
import { createSchemaLocalizationResolver } from './standard-schema';
import { createApiReferenceMdx } from './tex';
import type { ApiReferencePackageConfig } from './tex';

const root = path.resolve(import.meta.dirname, '../../../..');
const schemaPage = path.join(
  root,
  'apps/docs/src/modules/docs/contents/viz/data/transform/reference/_includes/schemas.zh.mdx',
);
const schemaNames = [
  'DataExecutionSchema',
  'DataTransformDeclarationSchema',
  'DataTransformSchema',
  'CustomDataTransformSchema',
  'ReducerOperationSchema',
  'ReducerMetricsSchema',
  'SelectorOperationSchema',
  'DataRegressionMethodSchema',
] as const;
const localize = createSchemaLocalizationResolver(
  schemaNames.map(name => ({
    schema: schemas[name],
    localizations: { zh: { descriptions: readSchemaDescriptions(schemaPage, name) } },
  })),
);

/** 数据变换公开参考生成 */
export const dataTransformApiReferenceConfig: ApiReferencePackageConfig = {
  packageName: '@retikz/data',
  packageDirectory: 'packages/viz/data',
  tsconfigPath: path.join(root, 'packages/viz/data/tsconfig.json'),
  entries: [
    {
      source: path.join(root, 'packages/viz/data/src/index.ts'),
      title: { zh: '`@retikz/data`', en: '`@retikz/data`' },
      symbols: [
        'IRDataSelectorOperation',
        'IRDataReducerOperation',
        'IRDataReducerMetrics',
        'IRDataTransform',

        'IRDataExecution',
        'IRDataTransformDeclaration',
        'IRDataRegressionMethod',

        'DataTransformOutputDescriptor',
        'DataTransformOutputModel',
        'DataOperatorRegistries',
        'DataTransformDefinitionRegistries',
        'DataTransformRegistries',
        'DataTransformContext',
        'DataTransformSemanticContext',
        'DataTransformDefinition',
        'InputDataTransformDefinition',
        'defineDataTransform',
        'AnyDataTransformDefinition',
        'DataTransformImplementation',
        'defineDataTransformImplementation',
        'AnyDataTransformImplementation',
        'RowSelection',
        'DataSelectorOperator',
        'DataSelectorDefinition',
        'defineDataSelector',
        'AnyDataSelectorDefinition',
        'DataReducerOperator',
        'DataReducerDefinition',
        'defineDataReducer',
        'AnyDataReducerDefinition',
        'DataSelectorImplementation',
        'defineDataSelectorImplementation',
        'AnyDataSelectorImplementation',
        'DataReducerImplementation',
        'defineDataReducerImplementation',
        'AnyDataReducerImplementation',
        'DataRegressionPair',
        'DataRegressionModel',
        'DataRegressionScore',
        'evaluateDataRegression',
        'DataRegressionFitOptions',
        'DataRegressionOperator',
        'DataRegressionDefinition',
        'defineDataRegression',
        'AnyDataRegressionDefinition',
        'DataRegressionImplementation',
        'defineDataRegressionImplementation',
        'AnyDataRegressionImplementation',
        'DataRegressionResolution',
        'FieldModel',
        'DataTransformOperator',
        'DataTransformStage',
        'DataTransformResolution',
        'DataTransformResult',
        'DataTransformDiagnostic',
        'InputDataTransformStage',
        'DataTransformInputDescriptor',
        'DataTransformExecutionRequirements',
        'DataTransformRequestOptions',
        'DataTransformStageImplementation',
        'DataTransformStageSupport',
        'DataTransformImplementationProvider',
        'DataTransformProviderRegistration',
        'DataTransformExecutionOptions',
        'DataTransformExecution',
        'DataTransformPreparation',
        'DataTransformExecutor',
        'DataInputBinding',
        'DataInputBindings',
        'resolveDataTransformRegistry',
        'resolveDataTransformImplementationRegistry',
        'resolveDataSelectorRegistry',
        'resolveDataSelectorImplementationRegistry',
        'resolveDataReducerRegistry',
        'resolveDataReducerImplementationRegistry',
        'resolveDataRegressionRegistry',
        'resolveDataRegressionImplementationRegistry',
        'resolveDataRegression',
        'DataTransformResolveOptions',
        'resolveDataTransforms',
        'resolveDataTransformOutputModel',
        'mergeDataExecution',
        'ingestDataTransformResult',
        'resolveCanonicalDataInput',
        'describeDataTransformInput',
        'createDataTransformExecutor',
        'executeDataTransforms',
        'DEFAULT_DATA_TRANSFORM_CONTEXT',
        'ApplyDataTransformsOptions',
        'applyDataTransformsToDataView',
        'applyDataTransforms',
        'collectDataTransformFields',
        'ApplyDataTransformsResult',
        'ApplyDataTransformsToDataViewResult',
      ],
    },
  ],
  translate: translateDataTransformApiReference,
  resolveSchemaLocalization: localize,
};

/** 数据变换公开参考生成 */
export const writeDataTransformApiReferenceMdx = async (outputDirectory: string): Promise<void> => {
  mkdirSync(outputDirectory, { recursive: true });
  for (const lang of ['zh', 'en'] as const) {
    const content = await createApiReferenceMdx(dataTransformApiReferenceConfig, lang);
    if (lang === 'en') assertDataTransformApiReferenceTranslated();
    writeReferenceFile(
      path.join(outputDirectory, `generated.${lang}.mdx`),
      `{/* Generated by pnpm generate:data-transform-api-reference. Do not edit manually. */}\n\n${content}\n`,
      'utf8',
    );
  }
};
