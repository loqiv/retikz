import { readFileSync } from 'node:fs';

import * as extension from '@retikz/extension';
import { describe, expect, it } from 'vitest';

type PackageManifest = {
  exports: Record<string, unknown>;
  publishConfig: { exports: Record<string, unknown> };
  dependencies: Record<string, string>;
  sideEffects: boolean;
};

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as PackageManifest;

describe('扩展公共条目', () => {
  it('公开 Schema 与工厂，不暴露内部解析函数或其他包的定义', () => {
    for (const name of [
      'CardinalBoundaryParamsSchema',
      'TicksMarkParamsSchema',
      'createRibbonProviderContribution',
      'ribbonPathDefinition',
      'RetikzExtensionError',
    ])
      expect(extension).toHaveProperty(name);
    expect(extension).not.toHaveProperty('parseMarkParams');
    expect(extension).not.toHaveProperty('assertEmptyMarkParams');

    expect(extension).not.toHaveProperty('circleDefinition');
    expect(extension).not.toHaveProperty('gridDefinition');
    expect(extension).not.toHaveProperty('surfaceDefinition');
  });

  it('具有一个源和已发布的条目，没有第 2 层或宿主依赖性', () => {
    expect(Object.keys(manifest.exports)).toEqual(['.']);
    expect(Object.keys(manifest.publishConfig.exports)).toEqual(['.']);
    expect(manifest.sideEffects).toBe(false);

    for (const name of ['@retikz/layout', '@retikz/standard', '@retikz/react', '@retikz/vanilla']) {
      expect(manifest.dependencies).not.toHaveProperty(name);
    }
  });
});

describe('根入口的定义与静态提供者集合', () => {
  const families = [
    {
      capability: 'shape',
      definitions: extension.extensionShapeDefinitions,
      providers: extension.extensionShapeProviders,
      pairs: [
        [extension.contourShapeDefinition, extension.contourShapeProvider],
        [extension.crossShapeDefinition, extension.crossShapeProvider],
        [extension.sectorShapeDefinition, extension.sectorShapeProvider],
        [extension.starShapeDefinition, extension.starShapeProvider],
        [extension.trapezoidShapeDefinition, extension.trapezoidShapeProvider],
        [extension.parallelogramShapeDefinition, extension.parallelogramShapeProvider],
        [extension.hexagonShapeDefinition, extension.hexagonShapeProvider],
        [extension.cylinderShapeDefinition, extension.cylinderShapeProvider],
        [extension.ellipticCapsuleShapeDefinition, extension.ellipticCapsuleShapeProvider],
      ],
    },
    {
      capability: 'arrow',
      definitions: extension.extensionArrowDefinitions,
      providers: extension.extensionArrowProviders,
      pairs: [
        [extension.diamondArrowDefinition, extension.diamondArrowProvider],
        [extension.openDiamondArrowDefinition, extension.openDiamondArrowProvider],
        [extension.barArrowDefinition, extension.barArrowProvider],
        [extension.crowFootArrowDefinition, extension.crowFootArrowProvider],
        [extension.straightBarbArrowDefinition, extension.straightBarbArrowProvider],
        [extension.kiteArrowDefinition, extension.kiteArrowProvider],
        [extension.openKiteArrowDefinition, extension.openKiteArrowProvider],
        [extension.squareArrowDefinition, extension.squareArrowProvider],
        [extension.openSquareArrowDefinition, extension.openSquareArrowProvider],
      ],
    },
    {
      capability: 'clip',
      definitions: extension.extensionClipDefinitions,
      providers: extension.extensionClipProviders,
      pairs: [
        [extension.circleClipDefinition, extension.circleClipProvider],
        [extension.ellipseClipDefinition, extension.ellipseClipProvider],
        [extension.polygonClipDefinition, extension.polygonClipProvider],
        [extension.pathClipDefinition, extension.pathClipProvider],
        [extension.compoundClipDefinition, extension.compoundClipProvider],
      ],
    },
    {
      capability: 'boundary',
      definitions: extension.extensionBoundaryDefinitions,
      providers: extension.extensionBoundaryProviders,
      pairs: [
        [extension.cardinalBoundaryDefinition, extension.cardinalBoundaryProvider],
        [extension.horizontalPortsBoundaryDefinition, extension.horizontalPortsBoundaryProvider],
        [extension.verticalPortsBoundaryDefinition, extension.verticalPortsBoundaryProvider],
        [extension.compassBoundaryDefinition, extension.compassBoundaryProvider],
        [extension.capsuleBoundaryDefinition, extension.capsuleBoundaryProvider],
        [extension.roundedRectBoundaryDefinition, extension.roundedRectBoundaryProvider],
        [extension.sidePortsBoundaryDefinition, extension.sidePortsBoundaryProvider],
        [extension.paddedRectBoundaryDefinition, extension.paddedRectBoundaryProvider],
        [extension.centerBoundaryDefinition, extension.centerBoundaryProvider],
      ],
    },
    {
      capability: 'mark',
      definitions: extension.extensionMarkDefinitions,
      providers: extension.extensionMarkProviders,
      pairs: [
        [extension.oplusMarkDefinition, extension.oplusMarkProvider],
        [extension.otimesMarkDefinition, extension.otimesMarkProvider],
        [extension.asteriskMarkDefinition, extension.asteriskMarkProvider],
        [extension.dashMarkDefinition, extension.dashMarkProvider],
        [extension.openStarMarkDefinition, extension.openStarMarkProvider],
        [extension.ticksMarkDefinition, extension.ticksMarkProvider],
        [extension.chevronsMarkDefinition, extension.chevronsMarkProvider],
        [extension.triangleMarkDefinition, extension.triangleMarkProvider],
        [extension.openTriangleMarkDefinition, extension.openTriangleMarkProvider],
        [extension.pentagonMarkDefinition, extension.pentagonMarkProvider],
        [extension.openPentagonMarkDefinition, extension.openPentagonMarkProvider],
        [extension.halfCircleMarkDefinition, extension.halfCircleMarkProvider],
        [extension.bullseyeMarkDefinition, extension.bullseyeMarkProvider],
        [extension.breakMarkDefinition, extension.breakMarkProvider],
      ],
    },
    {
      capability: 'pattern',
      definitions: extension.extensionPatternDefinitions,
      providers: extension.extensionPatternProviders,
      pairs: [
        [extension.checkerboardPatternDefinition, extension.checkerboardPatternProvider],
        [extension.bricksPatternDefinition, extension.bricksPatternProvider],
        [extension.staggeredDotsPatternDefinition, extension.staggeredDotsPatternProvider],
        [extension.starsPatternDefinition, extension.starsPatternProvider],
        [extension.honeycombPatternDefinition, extension.honeycombPatternProvider],
        [extension.wavesPatternDefinition, extension.wavesPatternProvider],
        [extension.chevronPatternDefinition, extension.chevronPatternProvider],
        [extension.trianglesPatternDefinition, extension.trianglesPatternProvider],
        [extension.crossesPatternDefinition, extension.crossesPatternProvider],
      ],
    },
  ] as const;
  for (const { capability, definitions, providers, pairs } of families) {
    it(capability + ' 保持集合顺序、注册键与定义实例一致', () => {
      expect(definitions).toHaveLength(pairs.length);
      expect(providers).toHaveLength(pairs.length);
      pairs.forEach(([definition, provider], index) => {
        expect(definitions[index]).toBe(definition);
        expect(providers[index]).toBe(provider);
        const name = 'kind' in definition ? definition.kind : definition.name;
        expect(provider.key).toEqual({ capability, name });
        expect(provider.makeDefinition([])).toBe(definition);
      });
    });
  }
});
