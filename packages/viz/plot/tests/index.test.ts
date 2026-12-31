import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import type { PathCommand } from '@retikz/core';
import { BuiltinDataScale } from '@retikz/data';
import type { AssertEqual } from '@retikz/foundation';
import * as ts from 'typescript/ast';
import { API as TypeScriptAPI } from 'typescript/sync';
import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';
import { literal, strictObject } from 'zod';

import * as plot from '../src';
import type {
  AnyCoordinateDefinition,
  AxisBaselineLayout,
  AxisGeometry,
  AxisPointFrame,
  AxisTextLayout,
  AxisTickLabelPlacement,
  AxisTickLabelPlacementContext,
  AxisTickShapePlacement,
  ChannelBindingContext,
  ChannelBindingField,
  ChannelMappingCapabilities,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateAxisProjectionContext,
  CoordinateDefinition,
  CoordinateFrame,
  CoordinateFrameContext,
  CoordinateFrameOptions,
  CoordinateGridLineContext,
  CoordinateGuideCapability,
  CoordinateGuideDefinition,
  CoordinateLayoutContext,
  CoordinateProjectionDefinition,
  DensifyCellContourOptions,
  MappedRoleValue,
  MarkChannels,
  PlotLineageLowerResult,
  PositionScale,
  SampleCurveCommandsOptions,
} from '../src';
import { resolveCoordinateRegistry, resolvePlotScaleRegistry } from '../src/providers';
import { resolveCoordinateFrame } from '../src/resolve';
import { BuiltinPlotColorScheme, ColorSchemeNameSchema, PlotScaleTypeSchema, PlotSchema } from '../src/schemas';
import { measureLabel } from './helpers/text-measurement';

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

const LINEAGE_ALLOWED_SCENE_SYMBOLS = new Set(['IRChild']);

const SHARED_PARSE_ALLOWED_CORE_RUNTIME_SYMBOLS = new Set([
  'CssColorSchema',
  'FontWeightKeyword',
  'NodeLabelPlacement',
  'NodeLabelPosition',
  'PathLabelPosition',
  'ShapeValueSchema',
  'Side',
]);
const GEOMETRY_ALLOWED_CORE_RUNTIME_SYMBOLS = new Set(['commandArcPointAt', 'commandArcSweep']);
const PROVIDERS_ALLOWED_CORE_RUNTIME_SYMBOLS = new Set(['pathLabelPositionRatioOf']);

type ParsedModuleDependencies = Readonly<{
  coreSceneViolations: ReadonlyArray<string>;
  coreRuntimeImports: ReadonlyArray<string>;
  relativeSpecifiers: ReadonlyArray<string>;
  runtimeRelativeSpecifiers: ReadonlyArray<string>;
}>;

const inspectImportTypeQualifier = (qualifier: ts.EntityName | undefined): string => {
  if (qualifier === undefined) return '*';
  if (ts.isIdentifier(qualifier)) return qualifier.text;
  return qualifier.right.text;
};

/** 基于 TypeScript AST 精准扫描顶层 import / export ... from、ImportTypeNode 与动态 import() 依赖 */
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

    const visitInlineImports = (node: ts.Node): void => {
      if (ts.isImportTypeNode(node)) {
        if (ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
          const specifier = node.argument.literal.text;
          if (specifier.startsWith('.')) {
            relativeSpecifiers.push(specifier);
          } else if (specifier === '@retikz/core') {
            const symbol = inspectImportTypeQualifier(node.qualifier);
            if (symbol === '*' || CORE_SCENE_TREE_SYMBOLS.has(symbol)) {
              coreSceneViolations.push(`import('@retikz/core').${symbol}`);
            }
          }
        }
      } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const firstArg = node.arguments.at(0);
        if (firstArg !== undefined && ts.isStringLiteral(firstArg)) {
          const specifier = firstArg.text;
          if (specifier.startsWith('.')) {
            relativeSpecifiers.push(specifier);
            runtimeRelativeSpecifiers.push(specifier);
          } else if (specifier === '@retikz/core') {
            coreRuntimeImports.push('dynamic import(@retikz/core)');
            coreSceneViolations.push('dynamic import(@retikz/core)');
          }
        } else {
          coreRuntimeImports.push('dynamic import(<expr>)');
        }
      }
      node.forEachChild(visitInlineImports);
    };
    sourceFile.forEachChild(visitInlineImports);
  } finally {
    if (sharedApi === undefined) api.close();
  }

  return { coreSceneViolations, coreRuntimeImports, relativeSpecifiers, runtimeRelativeSpecifiers };
};

const RESOLVE_VALUE_NAME_PATTERN = /^resolve[A-Z]/;
const RESOLVE_REGISTRY_NAME_PATTERN = /^resolve[A-Z].*Registry$/;

const hasExportModifier = (statement: ts.FunctionDeclaration | ts.VariableStatement): boolean =>
  statement.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false;

/** 基于 TypeScript AST 扫描非 resolve 层中的 `resolve[A-Z]` 函数、函数表达式、变量、参数与递归解构绑定声明（仅在指定注册表文件顶层导出时放行 `resolve*Registry`） */
const inspectResolveNamingViolations = (
  sourceText: string,
  fileName = 'module.ts',
  {
    sharedApi,
    allowRegistryException = false,
  }: Readonly<{ sharedApi?: TypeScriptAPI; allowRegistryException?: boolean }> = {},
): Array<string> => {
  const api = sharedApi ?? new TypeScriptAPI();
  const violations: Array<string> = [];

  const checkName = (name: string, kind: string, isExportedRegistryCandidate = false): void => {
    if (
      RESOLVE_VALUE_NAME_PATTERN.test(name) &&
      !(allowRegistryException && isExportedRegistryCandidate && RESOLVE_REGISTRY_NAME_PATTERN.test(name))
    ) {
      violations.push(`${kind} ${name}`);
    }
  };

  const visitBindingName = (binding: ts.BindingName, kind: string, isExportedRegistryCandidate = false): void => {
    if (ts.isIdentifier(binding)) {
      checkName(binding.text, kind, isExportedRegistryCandidate);
      return;
    }
    for (const element of binding.elements) {
      if (ts.isBindingElement(element) && element.name !== undefined) {
        visitBindingName(element.name, kind, false);
      }
    }
  };

  try {
    using retained = api.createSourceFile(fileName, sourceText);
    const { sourceFile } = retained;
    const topLevelExportedDeclarations = new Set<ts.Node>();
    for (const statement of sourceFile.statements) {
      if (ts.isFunctionDeclaration(statement)) {
        if (hasExportModifier(statement)) topLevelExportedDeclarations.add(statement);
      } else if (ts.isVariableStatement(statement) && hasExportModifier(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          topLevelExportedDeclarations.add(declaration);
        }
      }
    }

    const visit = (node: ts.Node): void => {
      if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
        checkName(node.name.text, 'function', topLevelExportedDeclarations.has(node));
      } else if (ts.isFunctionExpression(node) && node.name !== undefined) {
        checkName(node.name.text, 'function');
      } else if (ts.isVariableDeclaration(node)) {
        visitBindingName(node.name, 'const', topLevelExportedDeclarations.has(node));
      } else if (
        ts.isParameterDeclaration(node) &&
        (ts.isObjectBindingPattern(node.name) || ts.isArrayBindingPattern(node.name))
      ) {
        visitBindingName(node.name, 'param');
      }
      node.forEachChild(visit);
    };
    sourceFile.forEachChild(visit);
  } finally {
    if (sharedApi === undefined) api.close();
  }

  return violations;
};

const resolveTsModulePath = (fromFile: string, specifier: string, knownFiles: ReadonlySet<string>): string | null => {
  const base = resolve(fromFile, '..', specifier);
  const candidates: Array<string> = [base];
  if (specifier.endsWith('.js')) {
    candidates.push(`${base.slice(0, -3)}.ts`, `${base.slice(0, -3)}.tsx`);
  } else if (specifier.endsWith('.mjs')) {
    candidates.push(`${base.slice(0, -4)}.mts`);
  } else {
    candidates.push(`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'));
  }
  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) return candidate;
  }
  return null;
};

/** 基于 Tarjan 强连通分量（SCC）算法精准确认依赖图中的全部真实环路（含多环嵌套与自环），彻底避免 DFS 回边过滤漏检 */
const findGraphCyclesTarjan = (graph: ReadonlyMap<string, ReadonlyArray<string>>): Array<Array<string>> => {
  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: Array<string> = [];
  const cyclicComponents: Array<Array<string>> = [];

  const strongConnect = (node: string): void => {
    indices.set(node, nextIndex);
    lowLink.set(node, nextIndex);
    nextIndex += 1;
    stack.push(node);
    onStack.add(node);

    for (const next of graph.get(node) ?? []) {
      if (!indices.has(next)) {
        strongConnect(next);
        lowLink.set(node, Math.min(lowLink.get(node)!, lowLink.get(next)!));
      } else if (onStack.has(next)) {
        lowLink.set(node, Math.min(lowLink.get(node)!, indices.get(next)!));
      }
    }

    if (lowLink.get(node) === indices.get(node)) {
      const component: Array<string> = [];
      let member: string;
      do {
        member = stack.pop()!;
        onStack.delete(member);
        component.push(member);
      } while (member !== node);

      if (component.length > 1 || (graph.get(node)?.includes(node) ?? false)) {
        cyclicComponents.push(component.sort());
      }
    }
  };

  for (const node of graph.keys()) {
    if (!indices.has(node)) strongConnect(node);
  }

  return cyclicComponents;
};

/** 检查从任意起始节点出发沿依赖图是否可传递到达任意禁用目标节点，返回最短违规路径列表 */
const findReachableTargets = (
  graph: ReadonlyMap<string, ReadonlyArray<string>>,
  starts: ReadonlyArray<string>,
  isForbidden: (node: string) => boolean,
): Array<Array<string>> => {
  const paths: Array<Array<string>> = [];
  for (const start of starts) {
    const visited = new Set<string>([start]);
    const parent = new Map<string, string>();
    const queue: Array<string> = [start];
    let hit: string | undefined;

    while (queue.length > 0 && hit === undefined) {
      const current = queue.shift()!;
      for (const next of graph.get(current) ?? []) {
        if (visited.has(next)) continue;
        visited.add(next);
        parent.set(next, current);
        if (isForbidden(next)) {
          hit = next;
          break;
        }
        queue.push(next);
      }
    }

    if (hit !== undefined) {
      const chain: Array<string> = [hit];
      let cursor = parent.get(hit);
      while (cursor !== undefined) {
        chain.push(cursor);
        cursor = parent.get(cursor);
      }
      paths.push(chain.reverse());
    }
  }
  return paths;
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
    'makeColorSchemeResolver',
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
    'assembleAxisLayout',
    'buildCartesian1DAxisGeometry',
    'buildCartesianAxisGeometry',
    'buildDefaultAxisGeometry',
    'buildPolarAxisGeometry',
    'createStraightAxisGeometry',
    'fixedAxisTickLabelRotationOf',
    'layoutTickLabels',
    'normalHalfExtentOf',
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
    'isValidCssColor',
    'isValidShapeValue',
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
    'PointOrientationAlign',
    'PointAutoPaddingKind',
    'LegendSymbolKind',
    'ChannelTarget',
    'createColorChannelDefinition',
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
    expect(plot.BUILTIN_POSITION_SCALE_DESCRIPTORS.linear?.continuity).toBe(plot.PositionScaleContinuity.Continuous);
    expect(plot.resolvePositionScaleDescriptor('linear')).toBe(plot.BUILTIN_POSITION_SCALE_DESCRIPTORS.linear);
    expect(typeof plot.defineMarkLower).toBe('function');
    expect(typeof plot.resolveMarkLowerRegistry).toBe('function');
    expect(plot.BUILTIN_MARK_LOWERS.map(def => def.name)).toEqual(['point', 'interval', 'path', 'link']);
    expect(plot.PlotWarningCode.UnconsumedChannel).toBe('unconsumed-channel');
    expect(plot.DEFAULT_PLOT_WARNINGS).toContain(plot.PlotWarningCode.UnconsumedChannel);
    expect(plot.MarkLowerReferenceSchema.parse('point')).toBe('point');
    expect(plot.MarkLowerReferenceSchema.parse({ name: 'glow', params: { scale: 0.9 } })).toEqual({
      name: 'glow',
      params: { scale: 0.9 },
    });
    expect(plot.PositionFractionKeyword).toEqual({ Start: 'start', Center: 'center', End: 'end' });
    expect(plot.PositionFractionSchema.parse('center')).toBe('center');
    expect(plot.PositionFractionSchema.parse(0.25)).toBe(0.25);
    expect('PositionEdge' in plot).toBe(false);
    expect(plot.PathBaselineEncodingSchema.parse({ y: { fraction: 'start' } })).toEqual({ y: { fraction: 'start' } });
    expect('PathClosureKind' in plot).toBe(false);
    expect('PathClosureSchema' in plot).toBe(false);
    expect('ViewSpacingSchema' in plot).toBe(false);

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
    type NoFrameSupportsClosedPath = AssertEqual<
      'supportsClosedPath' extends keyof CoordinateFrame ? true : false,
      false
    >;
    type NoFrameDefaultPathClosed = AssertEqual<
      'defaultPathClosed' extends keyof CoordinateFrame ? true : false,
      false
    >;
    type NoFrameSupportsAxisMonotone = AssertEqual<
      'supportsAxisMonotoneCurve' extends keyof CoordinateFrame ? true : false,
      false
    >;
    type NoFrameSupportsCell = AssertEqual<
      'supportsCellProjection' extends keyof CoordinateFrame ? true : false,
      false
    >;
    type NoFrameSupportsSegment = AssertEqual<
      'supportsSegmentProjection' extends keyof CoordinateFrame ? true : false,
      false
    >;
    type NoOptionSupportsSegment = AssertEqual<
      'supportsSegmentProjection' extends keyof CoordinateFrameOptions ? true : false,
      false
    >;
    type NoOptionSupportsCell = AssertEqual<
      'supportsCellProjection' extends keyof CoordinateFrameOptions ? true : false,
      false
    >;
    type OptionNullableGeometrySlots = AssertEqual<
      null extends CoordinateFrameOptions['projectSegment']
        ? null extends CoordinateFrameOptions['projectPolyline']
          ? null extends CoordinateFrameOptions['projectCell']
            ? true
            : false
          : false
        : false,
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
    type NoScaleSetRange = AssertEqual<'setRange' extends keyof PositionScale ? true : false, false>;
    type NoScaleCoordinate = AssertEqual<'coordinate' extends keyof PositionScale ? true : false, false>;
    type NoGridLineCoordinate = AssertEqual<'coordinate' extends keyof CoordinateGridLineContext ? true : false, false>;
    type NoDefProjectionSchemas = AssertEqual<
      'projectionSchemas' extends keyof CoordinateDefinition ? true : false,
      false
    >;
    type NoDefCellProjectionChannels = AssertEqual<
      'cellProjectionChannels' extends keyof CoordinateDefinition ? true : false,
      false
    >;
    type NoDefChannels = AssertEqual<'channels' extends keyof CoordinateDefinition ? true : false, false>;
    type NoDefScaleBinding = AssertEqual<'scaleBinding' extends keyof CoordinateDefinition ? true : false, false>;
    type NoDefMaxAxisReservePasses = AssertEqual<
      'maxAxisReservePasses' extends keyof CoordinateDefinition ? true : false,
      false
    >;
    type NoDefRefineAxisReserve = AssertEqual<
      'refineAxisReserve' extends keyof CoordinateDefinition ? true : false,
      false
    >;
    type NoLayoutCtxRoles = AssertEqual<'roles' extends keyof CoordinateLayoutContext ? true : false, false>;
    type NoFrameCtxPlotArea = AssertEqual<'plotArea' extends keyof CoordinateFrameContext ? true : false, false>;
    type NoFrameCtxLogicalRanges = AssertEqual<
      'logicalRanges' extends keyof CoordinateFrameContext ? true : false,
      false
    >;
    type NoFrameCtxContinuities = AssertEqual<
      'continuities' extends keyof CoordinateFrameContext ? true : false,
      false
    >;
    type DefProjectionIsDefinition = AssertEqual<
      CoordinateDefinition['projection'],
      CoordinateProjectionDefinition | undefined
    >;
    type MappedRoleValueIsNumber = AssertEqual<MappedRoleValue, number>;
    type SlimChannelBindingKeys = AssertEqual<
      keyof ChannelBindingContext,
      'field' | 'scale' | 'dataView' | 'read' | 'mapping'
    >;
    type ChannelFieldIsGrouped = AssertEqual<ChannelBindingContext['field'], ChannelBindingField>;
    type SlimChannelMappingKeys = AssertEqual<
      keyof ChannelMappingCapabilities,
      'numeric' | 'paint' | 'shape' | 'direct' | 'attribute' | 'categoryDomain'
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
      NoFrameSupportsClosedPath,
      NoFrameDefaultPathClosed,
      NoFrameSupportsAxisMonotone,
      NoFrameSupportsCell,
      NoFrameSupportsSegment,
      NoOptionSupportsSegment,
      NoOptionSupportsCell,
      OptionNullableGeometrySlots,
      NoBaselineCurve,
      NoNodeDeliveries,
      NoPathDeliveries,
      NoNodeLabelDeliveries,
      NoPathLabelDeliveries,
      NoStyleTextAlign,
      NoScaleSetRange,
      NoScaleCoordinate,
      NoGridLineCoordinate,
      NoDefProjectionSchemas,
      NoDefCellProjectionChannels,
      NoDefChannels,
      NoDefScaleBinding,
      NoDefMaxAxisReservePasses,
      NoDefRefineAxisReserve,
      NoLayoutCtxRoles,
      NoFrameCtxPlotArea,
      NoFrameCtxLogicalRanges,
      NoFrameCtxContinuities,
      SlimChannelBindingKeys,
      ChannelFieldIsGrouped,
      SlimChannelMappingKeys,
      DefProjectionIsDefinition,
      MappedRoleValueIsNumber,
    ] = [
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ];
    expect(negativeTypeChecks.every(Boolean)).toBe(true);

    // 公开 PositionScale 为完全只读接口，不再暴露 setRange 且所有字段均不可重写
    const isReadonlyPositionScale: AssertEqual<PositionScale, Readonly<PositionScale>> = true;
    expect(isReadonlyPositionScale).toBe(true);

    const customLayoutCoord = plot.defineCoordinate({
      type: 'custom-typed-layout',
      schema: strictObject({ type: literal('custom-typed-layout') }),
      roles: ['x'],
      layout: (_op, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: { x: [0, ctx.size.width] as [number, number] },
        ringRadius: 42,
      }),
      createFrame: (_op, layout, ctx) => {
        const radius: number = layout.ringRadius;
        return plot.createCoordinateFrame(
          'custom-typed-layout',
          { x: { scale: ctx.scales.x } },
          {
            mapRoles: ([x]) => [Number(x)],
            projectPoint: () => [radius, 0],
          },
        );
      },
      guides: {
        projectGridLine: (_op, _frame, layout) => [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [layout.ringRadius, 0] },
        ],
      },
    });
    const heterogeneousRegistry: ReadonlyArray<AnyCoordinateDefinition> = [
      ...plot.BUILTIN_COORDINATES,
      customLayoutCoord,
    ];
    expect(heterogeneousRegistry.length).toBeGreaterThan(1);

    const wrongDiscriminatorSchema = strictObject({ type: literal('expected-discriminator') });
    type WrongDiscriminatorRejected = AssertEqual<
      { schema: typeof wrongDiscriminatorSchema } extends Pick<
        Parameters<typeof plot.defineCoordinate<'wrong-discriminator', { type: 'wrong-discriminator' }>>[0],
        'schema'
      >
        ? true
        : false,
      false
    >;
    type MissingLayoutFieldsRejected = AssertEqual<
      { layout: () => { extra: number } } extends Pick<
        Parameters<typeof plot.defineCoordinate<'missing-layout-fields', { type: 'missing-layout-fields' }>>[0],
        'layout'
      >
        ? true
        : false,
      false
    >;
    const invalidCoordinateChecks: readonly [WrongDiscriminatorRejected, MissingLayoutFieldsRejected] = [true, true];
    expect(invalidCoordinateChecks.every(Boolean)).toBe(true);

    // 运行期负向断言：真实解析的 polar2D CoordinateFrame 不携带独立投影元数据属性
    const polarResolution = resolveCoordinateFrame(
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [],
        coordinate: { type: 'polar2D' },
        marks: [
          {
            type: 'point',
            properties: { autoPadding: false },
            encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          },
        ],
      }),
      {
        rows: [
          { a: 0, r: 1 },
          { a: 1, r: 2 },
        ],
        model: [
          { name: 'a', type: 'continuous' },
          { name: 'r', type: 'continuous' },
        ],
        width: 300,
        height: 300,
        fontSize: 11,
        textMeasurer: measureLabel,
        registries: {
          coordinates: resolveCoordinateRegistry(),
          scales: resolvePlotScaleRegistry(),
        },
      },
    );
    expect(polarResolution.frame).not.toHaveProperty('parseCellProjection');
    expect(polarResolution.frame).not.toHaveProperty('parseSegmentProjection');
    expect(polarResolution.frame).not.toHaveProperty('cellProjectionChannels');
    expect(polarResolution.frame.roles.x.scale).not.toHaveProperty('withRange');
    expect(polarResolution.frame.roles.y?.scale).not.toHaveProperty('withRange');

    // 运行期负向断言：createCoordinateFrame 忽略历史选项与已移除布尔开关，保留三态几何槽位 null
    const legacyOptions = {
      mapRoles: () => [0],
      projectPoint: () => [0, 0],
      lowerAxis: () => [],
      lowerGrid: () => [],
      supportsSegmentProjection: false,
      supportsCellProjection: false,
      supportsClosedPath: true,
      defaultPathClosed: true,
      supportsAxisMonotoneCurve: false,
      projectSegment: null,
      projectPolyline: null,
      projectCell: null,
    } as unknown as CoordinateFrameOptions;
    const frame = plot.createCoordinateFrame('test-frame', { x: {} }, legacyOptions);
    expect(frame).not.toHaveProperty('lowerAxis');
    expect(frame).not.toHaveProperty('lowerGrid');
    expect(frame).not.toHaveProperty('supportsSegmentProjection');
    expect(frame).not.toHaveProperty('supportsCellProjection');
    expect(frame).not.toHaveProperty('supportsClosedPath');
    expect(frame).not.toHaveProperty('defaultPathClosed');
    expect(frame).not.toHaveProperty('supportsAxisMonotoneCurve');
    expect(frame.projectSegment).toBeNull();
    expect(frame.projectPolyline).toBeNull();
    expect(frame.projectCell).toBeNull();

    // 编译期类型存在性断言：新曲线/单元契约、空间引导契约与 PlotLineageLowerResult 均经包根导出
    const sampleOptions: SampleCurveCommandsOptions = { samples: 8, fit: 'smooth', closed: false };
    const densifyOptions: DensifyCellContourOptions = {
      samples: { primary: 16, secondary: 0 },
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
    const sample = (x: number): AxisPointFrame => ({ point: [x, 0], tangent: [1, 0], normal: [0, 1] });
    const geometry: AxisGeometry = {
      baseline: commands,
      straight: true,
      endpoints: [
        [0, 0],
        [10, 0],
      ],
      sampleAt: sample,
      sampleAtRatio: ratio => sample(ratio * 10),
      placeTickLabel: (context: AxisTickLabelPlacementContext): AxisTickLabelPlacement => ({
        position: context.frame.point,
      }),
    };
    const closedGeometry: AxisGeometry = {
      closed: true,
      baseline: commands,
      sampleAt: sample,
      sampleAtRatio: ratio => sample(ratio * 10),
    };
    const capability: CoordinateGuideCapability = {
      projectAxis: (_ctx: CoordinateAxisProjectionContext) => geometry,
      projectGridLine: (_ctx: CoordinateGridLineContext) => commands,
    };
    const noOpGridCapability: CoordinateGuideCapability = {
      projectGridLine: null,
    };
    const lineageResult: PlotLineageLowerResult | undefined = undefined;
    const projectionKeys: AssertEqual<keyof CoordinateAxisProjectionContext, 'axis' | 'logicalRanges' | 'roleRanges'> =
      true;
    const labelPlacementKeys: AssertEqual<
      keyof AxisTickLabelPlacementContext,
      'frame' | 'size' | 'rotate' | 'tickLength' | 'tickLabelGap'
    > = true;
    const guideKeys: AssertEqual<keyof CoordinateGuideDefinition, 'projectAxis' | 'projectGridLine'> = true;
    const capabilityKeys: AssertEqual<keyof CoordinateGuideCapability, keyof CoordinateGuideDefinition> = true;
    const axis: CoordinateAxisLayoutContext['axes'][number] = {
      guide: { type: 'axis', dimension: 'x' },
      candidateTicks: { values: [], labels: [] },
      visibleTicks: { values: [], labels: [] },
    };
    expect([projectionKeys, labelPlacementKeys, guideKeys, capabilityKeys]).toEqual([true, true, true, true]);
    expect(closedGeometry.closed).toBe(true);
    expect('AxisTickLabelAutoRotateSchema' in plot).toBe(false);
    expect('AxisTickLabelAutoHideSchema' in plot).toBe(false);
    expect(plot.AxisTickLabelAvoidKind.Stagger).toBe('stagger');
    expect(plot.AxisTickLabelAvoidStrategySchema).toBeDefined();
    expect(capability.projectAxis?.({ axis, logicalRanges: { x: [0, 10] } })?.baseline).toEqual(
      axisLayout.baseline?.commands,
    );
    expect(sampleOptions.samples).toBe(8);
    expect(densifyOptions.cornerRadius).toBe(4);
    expect(capability.projectGridLine?.({ role: 'x', mappedValue: 0 })).toEqual(commands);
    expect(noOpGridCapability.projectGridLine).toBeNull();
    expect(lineageResult).toBeUndefined();
  });

  it('AST 依赖与命名扫描器精准识别全部静态/内联/动态导入与解构命名违规（TC-22）', () => {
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
      type HiddenNode = import('@retikz/core').IRNode;
      type HiddenLower = import('../lower').LoweredPlotCandidate;
      const lazyCore = () => import('@retikz/core');
      const lazyLower = () => import('../lower');
    `);
    expect(disallowedMix.coreSceneViolations).toEqual([
      'IRScope',
      "import('@retikz/core').IRNode",
      'dynamic import(@retikz/core)',
    ]);
    expect(disallowedMix.coreRuntimeImports).toEqual([
      'side-effect import',
      'Side',
      'resolvePathLabelPlacement',
      'Side',
      'dynamic import(@retikz/core)',
    ]);
    expect(disallowedMix.relativeSpecifiers).toEqual(['../contract', './side-effect', '../lower', '../lower']);
    expect(disallowedMix.runtimeRelativeSpecifiers).toEqual(['./side-effect', '../lower']);

    // 合成源码反例：普通文件禁止 resolve*Registry、解构绑定、参数解构与命名函数表达式，放行重命名解构与对象属性键
    const nonProviderViolations = inspectResolveNamingViolations(`
      export type ResolveFoo = string;
      export interface ResolveBar { value: number }
      export const resolveFakeRegistry = () => ({});
      const resolvedValue = 1;
      const obj = { resolvePropKey: 1 };
      const { resolveField: fieldResolver } = { resolveField: () => 1 };
      const { resolveLeaked, nested: [resolveNested] } = { resolveLeaked: 1, nested: [2] };
      const resolveFoo = () => 1;
      export function resolveBar() { return 2; }
      const fnExpr = function resolveExpr() { return 3; };
      function withParam({ resolveParam }: { resolveParam: number }, [resolveTuple]: [number]) {
        return resolveParam + resolveTuple;
      }
      function withRenamedParam({ resolveField: ok }: { resolveField: number }) { return ok; }
    `);
    expect(nonProviderViolations).toEqual([
      'const resolveFakeRegistry',
      'const resolveLeaked',
      'const resolveNested',
      'const resolveFoo',
      'function resolveBar',
      'function resolveExpr',
      'param resolveParam',
      'param resolveTuple',
    ]);

    // providers/**/registry.ts 仅放行顶层导出的 resolve*Registry，仍拦截局部 resolve*Registry、解构与命名函数表达式
    const providerViolations = inspectResolveNamingViolations(
      `
      export const resolveChannelRegistry = () => ({});
      export function resolveCoordinateRegistry() { return new Map(); }
      const resolveLocalRegistry = () => ({});
      const fn = function resolveHiddenRegistry() { return {}; };
      const { resolveOops } = { resolveOops: 1 };
      `,
      'providers/channel/registry.ts',
      { allowRegistryException: true },
    );
    expect(providerViolations).toEqual([
      'const resolveLocalRegistry',
      'function resolveHiddenRegistry',
      'const resolveOops',
    ]);

    // 合成依赖图反例：传递可达性检出 compile -> helper -> lower，Tarjan SCC 检出多环嵌套中的受保护节点
    const syntheticCompileGraph = new Map<string, ReadonlyArray<string>>([
      ['pipeline/compile/a.ts', ['pipeline/helper.ts']],
      ['pipeline/helper.ts', ['pipeline/lower/b.ts']],
      ['pipeline/lower/b.ts', []],
    ]);
    expect(
      findReachableTargets(syntheticCompileGraph, ['pipeline/compile/a.ts'], node =>
        node.startsWith('pipeline/lower/'),
      ),
    ).toEqual([['pipeline/compile/a.ts', 'pipeline/helper.ts', 'pipeline/lower/b.ts']]);

    const syntheticMultiCycleGraph = new Map<string, ReadonlyArray<string>>([
      ['pipeline/a.ts', ['pipeline/b.ts', 'pipeline/compile/c.ts']],
      ['pipeline/b.ts', ['pipeline/a.ts']],
      ['pipeline/compile/c.ts', ['pipeline/b.ts']],
    ]);
    expect(findGraphCyclesTarjan(syntheticMultiCycleGraph)).toEqual([
      ['pipeline/a.ts', 'pipeline/b.ts', 'pipeline/compile/c.ts'],
    ]);

    // 模块路径解析覆盖 .ts、.js -> .ts 与未解析路径显式返回 null
    const sampleKnown = new Set([resolve(SRC_ROOT, 'shared/index.ts'), resolve(SRC_ROOT, 'error.ts')]);
    expect(resolveTsModulePath(resolve(SRC_ROOT, 'index.ts'), './error.ts', sampleKnown)).toBe(
      resolve(SRC_ROOT, 'error.ts'),
    );
    expect(resolveTsModulePath(resolve(SRC_ROOT, 'index.ts'), './error.js', sampleKnown)).toBe(
      resolve(SRC_ROOT, 'error.ts'),
    );
    expect(resolveTsModulePath(resolve(SRC_ROOT, 'index.ts'), './non-existent', sampleKnown)).toBeNull();
  });

  it('分层边界：七层单向依赖、compile/lower 传递隔离、Core 场景树与运行时收口、全包命名守卫与 SCC 无环检查', () => {
    const allFiles = listTypeScriptFiles(SRC_ROOT);
    const knownFiles = new Set(allFiles);
    const layerOrder = ['shared', 'schemas', 'contract', 'geometry', 'providers', 'resolve', 'pipeline'] as const;
    const layerRank = new Map<string, number>(layerOrder.map((layer, index) => [layer, index]));
    const zeroCoreRuntimePrefixes = [
      'shared/',
      'contract/',
      'providers/',
      'pipeline/compile/',
      'pipeline/locator.ts',
      'pipeline/lineage.ts',
      'pipeline/diagnostics.ts',
      'pipeline/provenance.ts',
      'pipeline/source-fields.ts',
      'pipeline/layer.ts',
      'error.ts',
    ] as const;
    const geometryIndexPath = resolve(SRC_ROOT, 'geometry/index.ts');
    const coreSceneViolations: Array<string> = [];
    const coreRuntimeViolations: Array<string> = [];
    const resolveNamingViolations: Array<string> = [];
    const reverseLayerViolations: Array<string> = [];
    const unresolvedRelativeImports: Array<string> = [];
    const geometrySelfBarrelViolations: Array<string> = [];
    const runtimeGraph = new Map<string, Array<string>>();
    const allDepsGraph = new Map<string, Array<string>>();

    using api = new TypeScriptAPI();
    for (const file of allFiles) {
      const rel = relative(SRC_ROOT, file).replace(/\\/g, '/');
      const isRootFile = !rel.includes('/');
      const topLayer = isRootFile ? '__root__' : rel.split('/')[0];
      const currentRank = layerRank.get(topLayer);

      const source = readFileSync(file, 'utf8');
      const {
        coreSceneViolations: fileCoreScene,
        coreRuntimeImports,
        relativeSpecifiers,
        runtimeRelativeSpecifiers,
      } = inspectSourceDependencies(source, rel, api);

      // 0. resolve/ 外仅允许 providers/**/registry.ts 与依赖 Core 场景树的 pipeline/lower/mark/registry.ts 顶层导出 resolve*Registry
      if (topLayer !== 'resolve') {
        const fileNamingViolations = inspectResolveNamingViolations(source, rel, {
          sharedApi: api,
          allowRegistryException:
            (rel.startsWith('providers/') && rel.endsWith('/registry.ts')) || rel === 'pipeline/lower/mark/registry.ts',
        });
        if (fileNamingViolations.length > 0) {
          resolveNamingViolations.push(`${rel}: ${fileNamingViolations.join(', ')}`);
        }
      }

      // 1. Core 场景树 IR 仅允许在 pipeline/lower/** 构造，仅保留 pipeline/lineage.ts 一处 type-only 窄白名单
      if (!rel.startsWith('pipeline/lower/')) {
        const disallowedScene =
          rel === 'pipeline/lineage.ts'
            ? fileCoreScene.filter(symbol => !LINEAGE_ALLOWED_SCENE_SYMBOLS.has(symbol))
            : fileCoreScene;
        if (disallowedScene.length > 0) {
          coreSceneViolations.push(`${rel}: ${disallowedScene.join(', ')}`);
        }
      }

      // 2. shared/parse.ts 仅允许 Core 纯值枚举与叶子 Schema，geometry/ 仅允许 Core 纯值弧几何原语，providers/ 仅允许纯值原语 pathLabelPositionRatioOf；其余零 Core 运行时区域禁止直接 Core 运行时导入
      if (rel === 'shared/parse.ts') {
        const disallowed = coreRuntimeImports.filter(symbol => !SHARED_PARSE_ALLOWED_CORE_RUNTIME_SYMBOLS.has(symbol));
        if (disallowed.length > 0) {
          coreRuntimeViolations.push(`${rel}: ${disallowed.join(', ')}`);
        }
      } else if (topLayer === 'geometry') {
        const disallowed = coreRuntimeImports.filter(symbol => !GEOMETRY_ALLOWED_CORE_RUNTIME_SYMBOLS.has(symbol));
        if (disallowed.length > 0) {
          coreRuntimeViolations.push(`${rel}: ${disallowed.join(', ')}`);
        }
      } else if (topLayer === 'providers') {
        const disallowed = coreRuntimeImports.filter(symbol => !PROVIDERS_ALLOWED_CORE_RUNTIME_SYMBOLS.has(symbol));
        if (disallowed.length > 0) {
          coreRuntimeViolations.push(`${rel}: ${disallowed.join(', ')}`);
        }
      } else if (
        zeroCoreRuntimePrefixes.some(prefix => (prefix.endsWith('/') ? rel.startsWith(prefix) : rel === prefix)) &&
        coreRuntimeImports.length > 0
      ) {
        coreRuntimeViolations.push(`${rel}: ${coreRuntimeImports.join(', ')}`);
      }

      const resolvedAll: Array<string> = [];
      const resolvedRuntime: Array<string> = [];
      for (const specifier of relativeSpecifiers) {
        const resolved = resolveTsModulePath(file, specifier, knownFiles);
        if (resolved === null) {
          unresolvedRelativeImports.push(`${rel} -> ${specifier}`);
          continue;
        }
        const resolvedRel = relative(SRC_ROOT, resolved).replace(/\\/g, '/');
        const targetLayer = resolvedRel.includes('/') ? resolvedRel.split('/')[0] : '__root__';
        const targetRank = layerRank.get(targetLayer);
        if (currentRank !== undefined && targetRank !== undefined && targetRank > currentRank) {
          reverseLayerViolations.push(`${rel} -> ${specifier} (${topLayer} -> ${targetLayer})`);
        }
        resolvedAll.push(resolvedRel);
        if (topLayer === 'geometry' && file !== geometryIndexPath && resolved === geometryIndexPath) {
          geometrySelfBarrelViolations.push(`${rel} -> ${specifier}`);
        }
      }
      for (const specifier of runtimeRelativeSpecifiers) {
        const resolved = resolveTsModulePath(file, specifier, knownFiles);
        if (resolved !== null) resolvedRuntime.push(relative(SRC_ROOT, resolved).replace(/\\/g, '/'));
      }
      allDepsGraph.set(rel, resolvedAll);
      runtimeGraph.set(rel, resolvedRuntime);
    }

    // 3. pipeline/compile/** 禁止直接或经任意中间模块/barrel 传递可达 pipeline/lower/**、locator 或 lineage
    const compileFiles = [...allDepsGraph.keys()].filter(rel => rel.startsWith('pipeline/compile/'));
    const compileToLowerViolations = findReachableTargets(
      allDepsGraph,
      compileFiles,
      rel => rel.startsWith('pipeline/lower/') || rel === 'pipeline/locator.ts' || rel === 'pipeline/lineage.ts',
    ).map(chain => chain.join(' -> '));

    const runtimeCycles = findGraphCyclesTarjan(runtimeGraph);
    const guardedPrefixes = ['shared/', 'schemas/', 'contract/', 'geometry/', 'resolve/', 'pipeline/compile/'];
    const guardedTypeCycles = findGraphCyclesTarjan(allDepsGraph).filter(component =>
      component.some(rel => guardedPrefixes.some(prefix => rel.startsWith(prefix))),
    );

    expect(unresolvedRelativeImports).toEqual([]);
    expect(coreSceneViolations).toEqual([]);
    expect(coreRuntimeViolations).toEqual([]);
    expect(resolveNamingViolations).toEqual([]);
    expect(reverseLayerViolations).toEqual([]);
    expect(compileToLowerViolations).toEqual([]);
    expect(geometrySelfBarrelViolations).toEqual([]);
    expect(runtimeCycles).toEqual([]);
    expect(guardedTypeCycles).toEqual([]);
  });

  it('开放字符串 schema 在 JSON Schema 中保留内置提示并拒绝纯空白', () => {
    expect(toJSONSchema(ColorSchemeNameSchema)).toMatchObject({
      anyOf: [{ type: 'string', enum: Object.values(BuiltinPlotColorScheme) }, { type: 'string' }],
    });
    expect(ColorSchemeNameSchema.parse(BuiltinPlotColorScheme.Viridis)).toBe(BuiltinPlotColorScheme.Viridis);
    expect(ColorSchemeNameSchema.parse('custom.brand')).toBe('custom.brand');
    expect(ColorSchemeNameSchema.safeParse('   ').success).toBe(false);

    expect(toJSONSchema(PlotScaleTypeSchema)).toMatchObject({
      anyOf: [{ type: 'string', enum: expect.arrayContaining(Object.values(BuiltinDataScale)) }, { type: 'string' }],
    });
    expect(PlotScaleTypeSchema.parse('custom.operation')).toBe('custom.operation');
    expect(PlotScaleTypeSchema.safeParse('   ').success).toBe(false);
  });
});
