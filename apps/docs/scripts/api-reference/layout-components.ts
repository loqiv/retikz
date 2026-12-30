import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { layoutComponentSchemaLocalizations } from './layout-components-schema';
import { translateLayoutComponentApiReference } from './layout-components.en';
import { writeReferenceFile } from './merged-reference';
import type { ApiReferencePackageConfig } from './tex';
import { createApiReferenceMdx } from './tex';

const repositoryRoot = path.resolve(import.meta.dirname, '../../../..');

/** 四个布局组件的公开 API 局部视图；共享原语与契约归 `mechanics/reference` 页面 */
export const layoutComponentApiReferenceConfigs = (
  name: 'FlexLayout' | 'GridLayout' | 'OverlayLayout' | 'TrackLayout',
): Array<ApiReferencePackageConfig> => {
  const builder = name[0].toLowerCase() + name.slice(1);
  const extras =
    name === 'FlexLayout'
      ? [
          'calculateFlexLayout',
          'FlexLayoutDirection',
          'FlexLayoutDirection',
          'FlexLayoutWrap',
          'FlexLayoutWrap',
          'FlexMainDistribution',
        ]
      : name === 'GridLayout'
        ? [
            'calculateGridLayout',
            'GridAutoFlow',
            'GridAutoFlow',
            'GridOverlapPolicy',
            'GridOverlapPolicy',
            'IRGridPlacement',
          ]
        : name === 'OverlayLayout'
          ? [
              'OverlayPlacementKind',
              'OverlayPlacementKind',
              'IROverlayPlacement',
              'LayoutSizeParticipation',
              'LayoutSizeParticipation',
            ]
          : [
              'TrackLayoutDirection',
              'TrackLayoutDirection',
              'TrackLayoutWrap',
              'TrackLayoutWrap',
              'TrackLayoutTrackScope',
              'TrackLayoutTrackScope',
              'IRTrackLayoutTrack',
              'IRTrackLayoutSlot',
            ];

  const reactSymbols =
    name === 'TrackLayout'
      ? [name, `${name}Props`, `${name}Item`, `${name}ItemProps`, 'TrackLayoutSlot', 'TrackLayoutSlotProps']
      : [name, `${name}Props`, `${name}Item`, `${name}ItemProps`];
  const reactPairs: Array<[string, string]> =
    name === 'TrackLayout'
      ? [
          [name, `${name}Props`],
          [`${name}Item`, `${name}ItemProps`],
          ['TrackLayoutSlot', 'TrackLayoutSlotProps'],
        ]
      : [
          [name, `${name}Props`],
          [`${name}Item`, `${name}ItemProps`],
        ];
  const vanillaSymbols =
    name === 'TrackLayout'
      ? [
          builder,
          `${name}Options`,
          `Input${name}Item`,
          'InputTrackLayoutSlot',
          `${name[0].toLowerCase()}${name.slice(1)}InputEmbedAdapter`,
        ]
      : [builder, `${name}Options`, `Input${name}Item`, `${name[0].toLowerCase()}${name.slice(1)}InputEmbedAdapter`];

  const owners = [
    {
      suffix: '-react',
      entry: '',
      symbols: reactSymbols,
      pairs: reactPairs,
    },
    {
      suffix: '-vanilla',
      entry: '',
      symbols: vanillaSymbols,
      pairs: [[builder, `${name}Options`]],
    },
    {
      suffix: '',
      entry: '',
      symbols: [
        `create${name}`,
        `Input${name}Config`,
        `IR${name}`,
        `IR${name}Item`,
        `${name}Artifact`,
        `${name[0].toLowerCase()}${name.slice(1)}Definition`,
        `${name[0].toLowerCase()}${name.slice(1)}Provider`,
        ...extras,
      ],
      pairs: [[`create${name}`, `Input${name}Config`]],
    },
  ];

  return owners.map(owner => {
    const packageDirectory = `packages/library/layout${owner.suffix}`;
    const packageName = `@retikz/layout${owner.suffix}${owner.entry}`;

    return {
      packageName,
      packageDirectory,
      tsconfigPath: path.resolve(repositoryRoot, packageDirectory, 'tsconfig.json'),
      entries: [
        {
          source: path.resolve(repositoryRoot, packageDirectory, `src${owner.entry}/index.ts`),
          title: { zh: `\`${packageName}\``, en: `\`${packageName}\`` },
          symbols: owner.symbols,
          symbolPairs: owner.pairs.map(([entry, input]) => [entry, input] as const),
        },
      ],
      translate: translateLayoutComponentApiReference,
      schemaLocalizations: layoutComponentSchemaLocalizations,
    };
  });
};

/** `@retikz/layout` 跨容器共享原语、轨道契约、辅助框与错误 API */
export const layoutSharedMechanicsApiReferenceConfig = (): ApiReferencePackageConfig => {
  const packageDirectory = 'packages/library/layout';
  const packageName = '@retikz/layout';

  return {
    packageName,
    packageDirectory,
    tsconfigPath: path.resolve(repositoryRoot, packageDirectory, 'tsconfig.json'),
    entries: [
      {
        source: path.resolve(repositoryRoot, packageDirectory, 'src/index.ts'),
        title: { zh: `\`${packageName}\``, en: `\`${packageName}\`` },
        symbols: [
          'LAYOUT_NAMESPACE',
          'LayoutType',
          'LayoutType',
          'LAYOUT_MAX_TRACKS_PER_AXIS',
          'LayoutAxisSizeKind',
          'LayoutAxisSizeKind',
          'LayoutItemKind',
          'LayoutItemKind',
          'LayoutAlignment',
          'LayoutAlignment',
          'LayoutAlignmentWithBaseline',
          'LayoutAlignmentWithBaseline',
          'LayoutDistribution',
          'LayoutDistribution',
          'LayoutOverflow',
          'LayoutOverflow',
          'LayoutSelfPointKind',
          'LayoutSelfPointKind',
          'LayoutSpacingKind',
          'LayoutSpacingKind',
          'IRLayoutContainerBox',
          'CanonicalLayoutContainerBox',
          'IRLayoutSize',
          'IRLayoutAxisSize',
          'IRLayoutSelfPoint',
          'IRLayoutTrackBreadth',
          'IRLayoutTrackSize',
          'IRLayoutItemBase',
          'IRLayoutItem',
          'resolveLayoutContainerBox',
          'calculateLayoutAxisSize',
          'InputLayoutAxisSizeResolution',
          'LayoutAxisSizeResolution',
          'contentRectOf',
          'positionedLayoutSlotOf',
          'InputPositionedLayoutSlot',
          'compensatedLayoutSum',
          'LayoutItemPlacement',
          'layoutItemPlacementsKey',
          'InputLayoutItem',
          'LayoutGroupCalculator',
          'LayoutGroupContext',
          'LayoutGroupResult',
          'intrinsicLayoutProposal',
          'exactLayoutProposal',

          'LayoutArtifact',
          'LayoutArtifactContainer',
          'LayoutArtifactItemBase',
          'LayoutArtifactRect',
          'LayoutSpacingArtifact',
          'LayoutTrackArtifact',
          'LayoutGuides',
          'LayoutGuideConfig',
          'InputLayoutGuides',
          'LayoutGuideOptions',
          'LayoutGuideLayer',
          'createLayoutGuides',
          'layoutGuides',
          'RetikzLayoutErrorCode',
          'RetikzLayoutErrorOptions',
          'RetikzLayoutError',
        ],
        symbolPairs: [
          ['calculateLayoutAxisSize', 'InputLayoutAxisSizeResolution'],
          ['positionedLayoutSlotOf', 'InputPositionedLayoutSlot'],
        ],
        declarationOnlySymbols: ['IRLayoutItem'],
      },
    ],
    translate: translateLayoutComponentApiReference,
    schemaLocalizations: layoutComponentSchemaLocalizations,
  };
};

/** 按公开导出生成双语参考，不将内部模块导出当作公开入口 */
export const writeLayoutComponentApiReferences = async (outputRoot: string): Promise<void> => {
  for (const name of ['FlexLayout', 'GridLayout', 'OverlayLayout', 'TrackLayout'] as const) {
    const slug = name.replace('Layout', '-layout').toLowerCase();
    const directory = path.resolve(outputRoot, slug, 'reference/_includes');
    mkdirSync(directory, { recursive: true });

    for (const lang of ['zh', 'en'] as const) {
      const sections: Array<string> = [];

      for (const config of layoutComponentApiReferenceConfigs(name))
        sections.push(await createApiReferenceMdx(config, lang));
      writeReferenceFile(
        path.resolve(directory, `generated.${lang}.mdx`),
        `{/* Generated by pnpm generate:layout-api-reference. Do not edit manually. */}\n\n${sections.join('\n\n')}\n`,
        'utf8',
      );
    }
  }

  const mechanicsDirectory = path.resolve(outputRoot, 'mechanics/reference/_includes');
  mkdirSync(mechanicsDirectory, { recursive: true });

  for (const lang of ['zh', 'en'] as const) {
    const section = await createApiReferenceMdx(layoutSharedMechanicsApiReferenceConfig(), lang);
    writeReferenceFile(
      path.resolve(mechanicsDirectory, `generated.${lang}.mdx`),
      `{/* Generated by pnpm generate:layout-api-reference. Do not edit manually. */}\n\n${section}\n`,
      'utf8',
    );
  }
};
