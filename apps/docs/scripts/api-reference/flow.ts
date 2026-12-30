import { mkdirSync } from 'node:fs';
import path from 'node:path';

import * as flowSchemas from '@retikz/link/flow';

import { SCHEMA_REGISTRY } from '../../src/modules/docs/components/mdx-content/zod-schema/schema-registry';
import { readSchemaDescriptions } from '../schema-reference/descriptions';
import { pathLabelSchemaDescriptions } from '../schema-reference/path';
import { assertFlowApiReferenceTranslated, translateFlowApiReference } from './flow.en';
import { writeReferenceFile } from './merged-reference';
import { createSchemaLocalizationResolver, resolveStandardSchemaLocalization } from './standard-schema';
import type { ApiReferenceLanguage, ApiReferencePackageConfig } from './tex';
import { createApiReferenceMdx } from './tex';

const repositoryRoot = path.resolve(import.meta.dirname, '../../../..');

const schemaReference = path.resolve(
  repositoryRoot,
  'apps/docs/src/modules/docs/contents/diagram/link/flow/reference/_includes/schemas.zh.mdx',
);

/** 复用 Schema 页的说明，固定排列的各分支保留独立词典 */
const resolveFlowSchemaLocalization = createSchemaLocalizationResolver([
  {
    schema: SCHEMA_REGISTRY.PathLabelSchema.schema,
    localizations: { zh: { descriptions: pathLabelSchemaDescriptions } },
  },
  ...(
    [
      'FlowDiagramSchema',
      'FlowNodeSchema',
      'FlowGroupSchema',
      'FlowLayoutSchema',
      'FlowEndpointTargetSchema',
      'FlowEdgeSchema',
      'FlowScopeRoutingSchema',
      'FlowRoutingSchema',
      'FlowDefaultsSchema',
    ] as const
  ).map(name => ({
    schema: flowSchemas[name],
    localizations: {
      zh: {
        descriptions: readSchemaDescriptions(
          schemaReference,
          name === 'FlowScopeRoutingSchema' ? 'FlowRoutingSchema' : name,
        ),
      },
    },
  })),
  {
    schema: flowSchemas.FlowDiagramArtifactSchema,
    localizations: {
      zh: {
        descriptions: {
          layout: '本次编译使用的布局 Definition',
          frame: '最终图示外框的分配边界与可见边界',
          regions: '本次编译包含的标题、说明、绘图区和图例区域',
          elements: '按作者包含关系组织的递归元素几何树',
          edges: '按 Source 顺序保存的根级连线几何',
        },
      },
    },
  },
]);

/** 按 React、Vanilla 与 Flow 公共契约组织参考入口 */
export const flowApiConfigs: ReadonlyArray<ApiReferencePackageConfig> = [
  {
    owner: 'link-react',
    symbols: [
      'FlowDiagram',
      'FlowDiagramProps',
      'FlowNode',
      'FlowNodeProps',
      'FlowNodes',
      'FlowNodesProps',
      'FlowGroup',
      'FlowGroupProps',
      'FlowLayout',
      'FlowLayoutProps',
      'FlowEdge',
      'FlowEdgeProps',
      'FlowEdges',
      'FlowEdgesProps',
    ],
    pairs: [
      ['FlowDiagram', 'FlowDiagramProps'],
      ['FlowNode', 'FlowNodeProps'],
      ['FlowNodes', 'FlowNodesProps'],
      ['FlowGroup', 'FlowGroupProps'],
      ['FlowLayout', 'FlowLayoutProps'],
      ['FlowEdge', 'FlowEdgeProps'],
      ['FlowEdges', 'FlowEdgesProps'],
    ] as const,
  },
  {
    owner: 'link-vanilla',
    symbols: [
      'flowDiagram',
      'FlowDiagramOptions',
      'normalizeFlowDiagram',
      'InputFlowDiagram',
      'flowDiagramInputEmbedAdapter',
    ],
    pairs: [
      ['flowDiagram', 'FlowDiagramOptions'],
      ['normalizeFlowDiagram', 'InputFlowDiagram'],
    ] as const,
  },
  {
    owner: 'link',
    symbols: [
      'defineFlowLayout',
      'FlowLayoutDefinition',
      'CanonicalFlowRouting',
      'FlowLayoutRoute',
      'FlowBendRoute',
      'FlowBezierRoute',
      'FlowBezierRouting',
      'FlowSmoothRouting',
      'FlowSmoothRoute',
      'FlowRoutePointsQuery',
      'FlowLayoutExecutionContext',
      'FlowRoutingCapability',
      'FlowLayoutLabelPlacement',
      'IRFlowEndpoint',
      'CanonicalFlowEndpoint',
      'FlowEndpointTarget',
      'InputFlowLayoutEdge',
      'FlowLayoutEdgeOutput',
      'FlowDiagramDefinitionOptions',
      'createFlowDiagramProviderContribution',
      'buildFlowLayoutCatalog',
      'routeFlowEdges',
      'FlowDiagramArtifact',
      'IRFlowDiagram',
    ],
    pairs: [] as const,
  },
].map(({ owner, symbols, pairs }): ApiReferencePackageConfig => ({
  packageName: `@retikz/${owner}`,
  packageDirectory: `packages/diagram/${owner}`,
  tsconfigPath: path.resolve(repositoryRoot, `packages/diagram/${owner}/tsconfig.json`),
  entries: [
    {
      source: path.resolve(repositoryRoot, `packages/diagram/${owner}/src/flow/index.ts`),
      title: { zh: `\`@retikz/${owner}/flow\``, en: `\`@retikz/${owner}/flow\`` },
      symbols,
      symbolPairs: pairs,
      ...(owner === 'link' ? { fullMemberSymbols: ['IRFlowDiagram'] } : {}),
    },
  ],
  translate: translateFlowApiReference,
  resolveSchemaLocalization: schema =>
    resolveFlowSchemaLocalization(schema) ?? resolveStandardSchemaLocalization(schema),
}));

/** 生成 Flow 双语公共 API include */
export const writeFlowApiReferenceMdx = async (outputDirectory: string): Promise<void> => {
  mkdirSync(outputDirectory, { recursive: true });

  for (const lang of ['zh', 'en'] as const satisfies ReadonlyArray<ApiReferenceLanguage>) {
    const sections: Array<string> = [];

    for (const config of flowApiConfigs) sections.push(await createApiReferenceMdx(config, lang));
    if (lang === 'en') assertFlowApiReferenceTranslated();
    writeReferenceFile(
      path.resolve(outputDirectory, `generated.${lang}.mdx`),
      `{/* Generated by pnpm generate:api-reference. Do not edit manually. */}\n\n${sections.join('\n\n')}\n`,
      'utf8',
    );
  }
};
