import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import type { PathCommand } from '@retikz/core';
import { BuiltinDataScale } from '@retikz/data';
import type { AssertEqual } from '@retikz/foundation';
import * as ts from 'typescript/ast';
import { API as TypeScriptAPI } from 'typescript/sync';
import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import * as plot from '../src';
import type {
  AxisBaselineLayout,
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateFrame,
  CoordinateFrameOptions,
  CoordinateGridLineContext,
  CoordinateGuideCapability,
  DensifyCellContourOptions,
  MarkChannels,
  PlotLineageLowerResult,
  SampleCurveCommandsOptions,
} from '../src';
import { BuiltinPlotColorScheme, ColorSchemeNameSchema, PlotScaleTypeSchema } from '../src/schemas';

const SRC_ROOT = resolve(import.meta.dirname, '../src');

const listTypeScriptFiles = (dir: string): Array<string> => {
  const files: Array<string> = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listTypeScriptFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.ts')) files.push(full);
  }
  return files;
};

const CORE_SCENE_TREE_SYMBOLS = new Set([
  'IRScene',
  'IRScope',
  'IRChild',
  'IRCoordinate',
  'IRStep',
  'IRPath',
  'IRPathBase',
  'IRNode',
  'IRNodeDefault',
  'IRNodeLabel',
  'IRPathLabel',
]);

const GEOMETRY_ALLOWED_CORE_RUNTIME_SYMBOLS = new Set([
  'commandArcPointAt',
  'commandArcSweep',
  'pathLabelPositionRatioOf',
]);

type ParsedModuleDependencies = Readonly<{
  coreSceneViolations: ReadonlyArray<string>;
  coreRuntimeImports: ReadonlyArray<string>;
  relativeSpecifiers: ReadonlyArray<string>;
  runtimeRelativeSpecifiers: ReadonlyArray<string>;
}>;

/** 基于 TypeScript AST 精准扫描顶层 import / export ... from 依赖（区分 import type、内联 type、别名、重导出与副作用导入） */
const inspectSourceDependencies = (
  sourceText: string,
  fileName = 'module.ts',
  sharedApi?: TypeScriptAPI,
): ParsedModuleDependencies => {
  const api = sharedApi ?? new TypeScriptAPI();
  const coreSceneViolations: Array<string> = [];
  const coreRuntimeImports: Array<string> = [];
  const relativeSpecifiers: Array<string> = [];
  const runtimeRelativeSpecifiers: Array<string> = [];

  try {
    using retained = api.createSourceFile(fileName, sourceText);
    const { sourceFile } = retained;

    for (const statement of sourceFile.statements) {
      if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
        const specifier = statement.moduleSpecifier.text;
        const clause = statement.importClause;

        const isClauseTypeOnly = clause?.phaseModifier === ts.SyntaxKind.TypeKeyword;

        if (specifier.startsWith('.')) {
          relativeSpecifiers.push(specifier);
          if (clause === undefined) {
            runtimeRelativeSpecifiers.push(specifier);
          } else if (!isClauseTypeOnly) {
            const hasRuntimeDefault = clause.name !== undefined;
            const bindings = clause.namedBindings;
            const hasRuntimeBinding =
              bindings === undefined
                ? false
                : ts.isNamespaceImport(bindings)
                  ? true
                  : bindings.elements.some(element => !element.isTypeOnly);
            if (hasRuntimeDefault || hasRuntimeBinding) {
              runtimeRelativeSpecifiers.push(specifier);
            }
          }
          continue;
        }

        if (specifier !== '@retikz/core') continue;

        if (clause === undefined) {
          coreRuntimeImports.push('side-effect import');
          continue;
        }

        if (clause.name !== undefined) {
          coreSceneViolations.push(`default import "${clause.name.text}" from @retikz/core`);
          if (!isClauseTypeOnly) coreRuntimeImports.push('default');
        }

        const bindings = clause.namedBindings;
        if (bindings === undefined) continue;
        if (ts.isNamespaceImport(bindings)) {
          coreSceneViolations.push(`import * as ${bindings.name.text} from @retikz/core`);
          if (!isClauseTypeOnly) coreRuntimeImports.push('*');
          continue;
        }

        for (const element of bindings.elements) {
          const original = (element.propertyName ?? element.name).text;
          if (CORE_SCENE_TREE_SYMBOLS.has(original)) {
            coreSceneViolations.push(original);
          }
          if (!isClauseTypeOnly && !element.isTypeOnly) {
            coreRuntimeImports.push(original);
          }
        }
        continue;
      }

      if (
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier !== undefined &&
        ts.isStringLiteral(statement.moduleSpecifier)
      ) {
        const specifier = statement.moduleSpecifier.text;
        const clause = statement.exportClause;

        if (specifier.startsWith('.')) {
          relativeSpecifiers.push(specifier);
          if (!statement.isTypeOnly) {
            const hasRuntimeExport =
              clause === undefined ||
              ts.isNamespaceExport(clause) ||
              clause.elements.some(element => !element.isTypeOnly);
            if (hasRuntimeExport) runtimeRelativeSpecifiers.push(specifier);
          }
          continue;
        }

        if (specifier !== '@retikz/core') continue;

        if (clause === undefined) {
          coreSceneViolations.push('export * from @retikz/core');
          if (!statement.isTypeOnly) coreRuntimeImports.push('*');
          continue;
        }

        if (ts.isNamespaceExport(clause)) {
          coreSceneViolations.push(`export * as ${clause.name.text} from @retikz/core`);
          if (!statement.isTypeOnly) coreRuntimeImports.push('*');
          continue;
        }

        for (const element of clause.elements) {
          const original = (element.propertyName ?? element.name).text;
          if (CORE_SCENE_TREE_SYMBOLS.has(original)) {
            coreSceneViolations.push(`re-export ${original}`);
          }
          if (!statement.isTypeOnly && !element.isTypeOnly) {
            coreRuntimeImports.push(original);
          }
        }
      }
    }
  } finally {
    if (sharedApi === undefined) api.close();
  }

  return { coreSceneViolations, coreRuntimeImports, relativeSpecifiers, runtimeRelativeSpecifiers };
};

const resolveTsModulePath = (fromFile: string, specifier: string, knownFiles: ReadonlySet<string>): string | null => {
  const base = resolve(fromFile, '..', specifier);
  for (const candidate of [`${base}.ts`, join(base, 'index.ts')]) {
    if (knownFiles.has(candidate)) return candidate;
  }
  return null;
};

const findDependencyCycles = (graph: ReadonlyMap<string, ReadonlyArray<string>>): Array<string> => {
  const state = new Map<string, 'visiting' | 'visited'>();
  const stack: Array<string> = [];
  const cycles: Array<string> = [];

  const dfs = (node: string): void => {
    state.set(node, 'visiting');
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      const nextState = state.get(next);
      if (nextState === 'visiting') {
        const start = stack.indexOf(next);
        cycles.push(
          [...stack.slice(start), next].map(item => relative(SRC_ROOT, item).replace(/\\/g, '/')).join(' -> '),
        );
      } else if (nextState === undefined) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(node, 'visited');
  };

  for (const node of graph.keys()) {
    if (state.get(node) === undefined) dfs(node);
  }
  return cycles;
};

describe('@retikz/plot 公开接口', () => {
  it.each([
    'INTERPOLATOR_BY_COLOR_SCHEME',
    'lowerPoint',
    'calculateSafeExtent',
    'BUILTIN_SCALE_TYPES',
    'BUILTIN_COLOR_SCHEMES',
    'DEFAULT_PLOT_COLORS',
    'PLOT_SHAPE_PALETTE',
    'createColorSchemeResolver',
    'requireBuiltinColorSchemeInterpolator',
    'buildDatumMeta',
    'decorateDatum',
    'markBase',
    'refineTrackArrangement',
    'buildPointGlyphStyle',
    'hasProjectCell',
    'cellGeometryAnchor',
    'isRenderableCellGeometry',
    'RETIKZ_POLAR_SEGMENT_SAMPLES',
    'isCartesianCoordinateFrame',
    'isCartesian1DCoordinateFrame',
    'isPolarCoordinateFrame',
    'isPolar1DCoordinateFrame',
    'buildCellGeometryNode',
    'CoordinateCurve',
    'pointsToLineCommands',
    'stitchPathCommands',
    'resolveArcCommandGeometry',
    'calculateArcCommandGeometry',
    'createDeterministicRandom',
    'sampleTruncatedNormal',
    'DRAWABLE_HOST_PROPERTY_KEYS',
    'NODE_HOST_PROPERTY_KEYS',
    'NODE_STATIC_STYLE_KEYS',
    'NODE_STATIC_LAYOUT_KEYS',
    'PATH_RIBBON_HOST_PROPERTY_KEYS',
    'PATH_HOST_PROPERTY_KEYS',
    'PATH_STYLE_KEYS',
    'PATH_STATIC_STYLE_KEYS',
    'parsePlotFontWeight',
    'parsePlotContextualColor',
    'createMarkValueResolver',
    'PlotLayerZIndex',
    'PlotLinkStepTargetSchema',
    'PlotLinkStepControlSchema',
    'PlotLinkStepAxisTargetSchema',
    'calculateContourAabbCenter',
    'projectDefaultCoordinateGridLine',
    'getUnencodedMarkProperties',
    'isBuiltinScaleOperation',
    'DefinePositionAdjustment',
    'JitterSpanKind',
    'PlotRandomDistributionKind',
    'MarkOrientationKind',
    'MarkOrientationAlign',
    'PointAutoPaddingKind',
    'LegendSymbolKind',
  ])('内部实现与可变容器 %s 不经包根暴露', key => {
    expect(plot).not.toHaveProperty(key);
  });

  it('包根暴露通用坐标契约助手与空间引导契约类型，并确保旧下沉契约保持移除', () => {
    expect(plot.DEFAULT_CURVE_SAMPLES).toBe(16);
    expect(Object.isFrozen(plot.DEFAULT_PLOT_WARNINGS)).toBe(true);
    expect(typeof plot.canProjectCell).toBe('function');
    expect(typeof plot.densifyCellContour).toBe('function');
    expect(typeof plot.projectCoordinateCell).toBe('function');
    expect(typeof plot.sampleCurveCommands).toBe('function');
    expect(typeof plot.canProjectSegment).toBe('function');
    expect(typeof plot.projectCoordinateSegment).toBe('function');
    expect(typeof plot.canProjectPolyline).toBe('function');
    expect(typeof plot.projectCoordinatePolyline).toBe('function');
    expect(typeof plot.canProjectGridLine).toBe('function');
    expect(typeof plot.projectCoordinateGridLine).toBe('function');
    expect(plot.LegendForm.Swatch).toBe('swatch');

    // 编译期正向与负向契约断言
    type NoFrameProject = AssertEqual<'project' extends keyof CoordinateFrame ? true : false, false>;
    type NoFrameParseCell = AssertEqual<'parseCellProjection' extends keyof CoordinateFrame ? true : false, false>;
    type NoFrameParseSegment = AssertEqual<
      'parseSegmentProjection' extends keyof CoordinateFrame ? true : false,
      false
    >;
    type NoFrameCellChannels = AssertEqual<
      'cellProjectionChannels' extends keyof CoordinateFrame ? true : false,
      false
    >;
    type NoFrameLowerAxis = AssertEqual<'lowerAxis' extends keyof CoordinateFrame ? true : false, false>;
    type NoFrameLowerGrid = AssertEqual<'lowerGrid' extends keyof CoordinateFrame ? true : false, false>;
    type NoOptionLowerAxis = AssertEqual<'lowerAxis' extends keyof CoordinateFrameOptions ? true : false, false>;
    type NoOptionLowerGrid = AssertEqual<'lowerGrid' extends keyof CoordinateFrameOptions ? true : false, false>;
    type HasOptionSupportsSegment = AssertEqual<
      'supportsSegmentProjection' extends keyof CoordinateFrameOptions ? true : false,
      true
    >;
    type NoBaselineCurve = AssertEqual<'curve' extends keyof AxisBaselineLayout ? true : false, false>;
    type NoNodeDeliveries = AssertEqual<'nodeDeliveries' extends keyof MarkChannels ? true : false, false>;
    type NoPathDeliveries = AssertEqual<'pathDeliveries' extends keyof MarkChannels ? true : false, false>;
    type NoNodeLabelDeliveries = AssertEqual<'nodeLabelDeliveries' extends keyof MarkChannels ? true : false, false>;
    type NoPathLabelDeliveries = AssertEqual<'pathLabelDeliveries' extends keyof MarkChannels ? true : false, false>;
    type NoStyleTextAlign = AssertEqual<
      'textAlign' extends keyof NonNullable<AxisTextLayout['style']> ? true : false,
      false
    >;
    const negativeTypeChecks: readonly [
      NoFrameProject,
      NoFrameParseCell,
      NoFrameParseSegment,
      NoFrameCellChannels,
      NoFrameLowerAxis,
      NoFrameLowerGrid,
      NoOptionLowerAxis,
      NoOptionLowerGrid,
      HasOptionSupportsSegment,
      NoBaselineCurve,
      NoNodeDeliveries,
      NoPathDeliveries,
      NoNodeLabelDeliveries,
      NoPathLabelDeliveries,
      NoStyleTextAlign,
    ] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];
    expect(negativeTypeChecks.every(Boolean)).toBe(true);

    // 运行期负向断言：createCoordinateFrame 忽略历史 lowerAxis / lowerGrid 选项，保留 supportsSegmentProjection
    const legacyOptions = {
      lowerAxis: () => [],
      lowerGrid: () => [],
      supportsSegmentProjection: false,
    } as unknown as CoordinateFrameOptions;
    const frame = plot.createCoordinateFrame('test-frame', ['x'], () => [0, 0], legacyOptions);
    expect(frame).not.toHaveProperty('lowerAxis');
    expect(frame).not.toHaveProperty('lowerGrid');
    expect(frame.supportsSegmentProjection).toBe(false);

    // 编译期类型存在性断言：新曲线/单元契约、空间引导契约与 PlotLineageLowerResult 均经包根导出
    const sampleOptions: SampleCurveCommandsOptions = { samples: 8, fit: 'smooth', closed: false };
    const densifyOptions: DensifyCellContourOptions = {
      curvedPrimary: true,
      curvedSecondary: false,
      cornerRadius: 4,
      roles: ['x', 'y'],
    };
    const commands: ReadonlyArray<PathCommand> = [
      { kind: 'move', to: [0, 0] },
      { kind: 'line', to: [10, 0] },
    ];
    const baseline: AxisBaselineLayout = { commands };
    const tickShape: AxisTickShapePlacement = { point: [0, 0], normal: [0, 1], tangent: [1, 0] };
    const textLayout: AxisTextLayout = { text: '0', position: [0, 10], size: { width: 8, height: 11 } };
    const axisLayout: CoordinateAxisLayout = { baseline, tickShapes: [tickShape], tickLabels: [textLayout] };
    const capability: CoordinateGuideCapability = {
      layoutAxes: (_ctx: CoordinateAxisLayoutContext) => [axisLayout],
      projectGridLine: (_ctx: CoordinateGridLineContext) => commands,
    };
    const noOpGridCapability: CoordinateGuideCapability = {
      projectGridLine: null,
    };
    const lineageResult: PlotLineageLowerResult | undefined = undefined;
    expect(sampleOptions.samples).toBe(8);
    expect(densifyOptions.cornerRadius).toBe(4);
    expect(capability.projectGridLine?.({ role: 'x', coordinate: 0 })).toEqual(commands);
    expect(noOpGridCapability.projectGridLine).toBeNull();
    expect(lineageResult).toBeUndefined();
  });

  it('AST 依赖扫描器精准识别 type-only、内联 type、别名、重导出与副作用导入', () => {
    const pureType = inspectSourceDependencies(`
      import type { Side, PathCommand } from '@retikz/core';
      import { type TextBlockMetrics as Metrics } from '@retikz/core';
      export type { Side } from '@retikz/core';
      // import { Side } from '@retikz/core';
      const literal = "import '@retikz/core'";
    `);
    expect(pureType.coreSceneViolations).toEqual([]);
    expect(pureType.coreRuntimeImports).toEqual([]);

    const allowedGeometryValues = inspectSourceDependencies(`
      import { commandArcPointAt, commandArcSweep, pathLabelPositionRatioOf } from '@retikz/core';
      import type { PathCommand } from '@retikz/core';
    `);
    expect(allowedGeometryValues.coreSceneViolations).toEqual([]);
    expect(allowedGeometryValues.coreRuntimeImports).toEqual([
      'commandArcPointAt',
      'commandArcSweep',
      'pathLabelPositionRatioOf',
    ]);

    const disallowedMix = inspectSourceDependencies(`
      import '@retikz/core';
      import { type IRScope, Side as CoreSide, resolvePathLabelPlacement } from '@retikz/core';
      export { Side } from '@retikz/core';
      import { type CoordinateFrame } from '../contract';
      import './side-effect';
    `);
    expect(disallowedMix.coreSceneViolations).toEqual(['IRScope']);
    expect(disallowedMix.coreRuntimeImports).toEqual([
      'side-effect import',
      'Side',
      'resolvePathLabelPlacement',
      'Side',
    ]);
    expect(disallowedMix.relativeSpecifiers).toEqual(['../contract', './side-effect']);
    expect(disallowedMix.runtimeRelativeSpecifiers).toEqual(['./side-effect']);
  });

  it('分层边界：七层严格单向依赖、Core 场景树与运行时依赖收口、零运行时环与受保护层零类型环', () => {
    const allFiles = listTypeScriptFiles(SRC_ROOT);
    const knownFiles = new Set(allFiles);
    const layerOrder = ['shared', 'schemas', 'contract', 'geometry', 'providers', 'resolve', 'pipeline'] as const;
    const layerRank = new Map<string, number>(layerOrder.map((layer, index) => [layer, index]));
    const zeroCoreRuntimePrefixes = [
      'shared/',
      'contract/coordinate/',
      'contract/channel/',
      'contract/mark/',
      'providers/channel/',
      'providers/mark/',
      'providers/theme/',
      'providers/position-adjustment/',
    ] as const;
    const geometryIndexPath = resolve(SRC_ROOT, 'geometry/index.ts');
    const coreSceneViolations: Array<string> = [];
    const coreRuntimeViolations: Array<string> = [];
    const reverseLayerViolations: Array<string> = [];
    const geometrySelfBarrelViolations: Array<string> = [];
    const runtimeGraph = new Map<string, Array<string>>();
    const allDepsGraph = new Map<string, Array<string>>();

    using api = new TypeScriptAPI();
    for (const file of allFiles) {
      const rel = relative(SRC_ROOT, file).replace(/\\/g, '/');
      const topLayer = rel.split('/')[0];
      const currentRank = layerRank.get(topLayer);
      if (currentRank === undefined) continue;

      const source = readFileSync(file, 'utf8');
      const {
        coreSceneViolations: fileCoreScene,
        coreRuntimeImports,
        relativeSpecifiers,
        runtimeRelativeSpecifiers,
      } = inspectSourceDependencies(source, rel, api);

      // 1. pipeline 之下的全部层禁止导入或重导出 Core 场景树 IR（仅 contract/channel/define.ts 保留 ChannelWriters 类型写入面）
      if (topLayer !== 'pipeline' && rel !== 'contract/channel/define.ts' && fileCoreScene.length > 0) {
        coreSceneViolations.push(`${rel}: ${fileCoreScene.join(', ')}`);
      }
      if (rel === 'contract/channel/define.ts' && coreRuntimeImports.length > 0) {
        coreRuntimeViolations.push(`${rel}: ${coreRuntimeImports.join(', ')}`);
      }

      // 2. geometry/ 仅允许 3 个 Core 纯值几何原语；零 Core 运行时区域禁止任何直接 Core 运行时导入
      if (topLayer === 'geometry') {
        const disallowed = coreRuntimeImports.filter(symbol => !GEOMETRY_ALLOWED_CORE_RUNTIME_SYMBOLS.has(symbol));
        if (disallowed.length > 0) {
          coreRuntimeViolations.push(`${rel}: ${disallowed.join(', ')}`);
        }
      } else if (zeroCoreRuntimePrefixes.some(prefix => rel.startsWith(prefix)) && coreRuntimeImports.length > 0) {
        coreRuntimeViolations.push(`${rel}: ${coreRuntimeImports.join(', ')}`);
      }

      const resolvedAll: Array<string> = [];
      const resolvedRuntime: Array<string> = [];
      for (const specifier of relativeSpecifiers) {
        const targetAbs = resolve(file, '..', specifier);
        const targetRel = relative(SRC_ROOT, targetAbs).replace(/\\/g, '/');
        const targetLayer = targetRel.split('/')[0];
        const targetRank = layerRank.get(targetLayer);
        if (targetRank !== undefined && targetRank > currentRank) {
          reverseLayerViolations.push(`${rel} -> ${specifier} (${topLayer} -> ${targetLayer})`);
        }
        const resolved = resolveTsModulePath(file, specifier, knownFiles);
        if (resolved !== null) {
          resolvedAll.push(resolved);
          if (topLayer === 'geometry' && file !== geometryIndexPath && resolved === geometryIndexPath) {
            geometrySelfBarrelViolations.push(`${rel} -> ${specifier}`);
          }
        }
      }
      for (const specifier of runtimeRelativeSpecifiers) {
        const resolved = resolveTsModulePath(file, specifier, knownFiles);
        if (resolved !== null) resolvedRuntime.push(resolved);
      }
      allDepsGraph.set(file, resolvedAll);
      runtimeGraph.set(file, resolvedRuntime);
    }

    const runtimeCycles = findDependencyCycles(runtimeGraph);
    const guardedPrefixes = ['shared/', 'schemas/', 'contract/', 'geometry/', 'pipeline/path-commands.ts'];
    const guardedTypeCycles = findDependencyCycles(allDepsGraph).filter(cycle =>
      guardedPrefixes.some(prefix => cycle.includes(prefix)),
    );

    expect(coreSceneViolations).toEqual([]);
    expect(coreRuntimeViolations).toEqual([]);
    expect(reverseLayerViolations).toEqual([]);
    expect(geometrySelfBarrelViolations).toEqual([]);
    expect(runtimeCycles).toEqual([]);
    expect(guardedTypeCycles).toEqual([]);
  });

  it('开放字符串 schema 在 JSON Schema 中保留内置提示并拒绝纯空白', () => {
    expect(toJSONSchema(ColorSchemeNameSchema)).toMatchObject({
      anyOf: [
        { type: 'string', enum: Object.values(BuiltinPlotColorScheme) },
        { type: 'string', minLength: 1 },
      ],
    });
    expect(ColorSchemeNameSchema.parse(BuiltinPlotColorScheme.Viridis)).toBe(BuiltinPlotColorScheme.Viridis);
    expect(ColorSchemeNameSchema.parse('custom.brand')).toBe('custom.brand');
    expect(ColorSchemeNameSchema.safeParse('   ').success).toBe(false);

    expect(toJSONSchema(PlotScaleTypeSchema)).toMatchObject({
      anyOf: [
        { type: 'string', enum: expect.arrayContaining(Object.values(BuiltinDataScale)) },
        { type: 'string', minLength: 1 },
      ],
    });
    expect(PlotScaleTypeSchema.parse('custom.operation')).toBe('custom.operation');
    expect(PlotScaleTypeSchema.safeParse('   ').success).toBe(false);
  });
});
