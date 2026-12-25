import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import type { PathCommand } from '@retikz/core';
import { BuiltinDataScale } from '@retikz/data';
import type { AssertEqual } from '@retikz/foundation';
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

type ParsedModuleDependencies = Readonly<{
  coreViolations: ReadonlyArray<string>;
  relativeSpecifiers: ReadonlyArray<string>;
  runtimeRelativeSpecifiers: ReadonlyArray<string>;
}>;

/** 剥离 TS 单行/多行注释（保留字符串字面量，避免误判注释或字符串中的伪导入） */
const stripComments = (source: string): string => {
  let result = '';
  let index = 0;
  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      result += ch;
      index += 1;
      while (index < source.length) {
        const cur = source[index];
        result += cur;
        index += 1;
        if (cur === '\\' && index < source.length) {
          result += source[index];
          index += 1;
        } else if (cur === quote) {
          break;
        }
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      index += 2;
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      index += 2;
      while (index + 1 < source.length && !(source[index] === '*' && source[index + 1] === '/')) index += 1;
      index += 2;
      result += ' ';
      continue;
    }
    result += ch;
    index += 1;
  }
  return result;
};

const inspectCoreClause = (kind: 'import' | 'export', clauseText: string, violations: Array<string>): void => {
  const trimmed = clauseText
    .trim()
    .replace(/^type\s+/, '')
    .trim();
  if (trimmed === '*') {
    violations.push(`${kind} * from @retikz/core`);
    return;
  }
  const nsMatch = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(trimmed);
  if (nsMatch !== null) {
    violations.push(`${kind} * as ${nsMatch[1]} from @retikz/core`);
    return;
  }
  const braceStart = trimmed.indexOf('{');
  const braceEnd = trimmed.lastIndexOf('}');
  if (braceStart === -1 || braceEnd === -1) {
    if (trimmed.length > 0) violations.push(`default ${kind} "${trimmed}" from @retikz/core`);
    return;
  }
  const beforeBrace = trimmed.slice(0, braceStart).replace(/,\s*$/, '').trim();
  if (beforeBrace.length > 0) violations.push(`default ${kind} "${beforeBrace}" from @retikz/core`);
  const inside = trimmed.slice(braceStart + 1, braceEnd);
  for (const part of inside.split(',')) {
    const cleaned = part
      .trim()
      .replace(/^type\s+/, '')
      .trim();
    if (cleaned.length === 0) continue;
    const original = cleaned.split(/\s+as\s+/)[0]?.trim();
    if (original && CORE_SCENE_TREE_SYMBOLS.has(original)) {
      violations.push(kind === 'export' ? `re-export ${original}` : original);
    }
  }
};

const inspectSourceDependencies = (sourceText: string): ParsedModuleDependencies => {
  const cleaned = stripComments(sourceText);
  const coreViolations: Array<string> = [];
  const relativeSpecifiers: Array<string> = [];
  const runtimeRelativeSpecifiers: Array<string> = [];

  // 匹配顶层 import / export ... from '...'（含具名、默认、命名空间、星号重导出）
  const statementPattern = /(?:^|[\r\n;])\s*(import|export)\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  for (const match of cleaned.matchAll(statementPattern)) {
    const kind = match[1] as 'import' | 'export';
    const clause = match[2];
    const specifier = match[3];
    const isTypeOnly = /^type\s+/.test(clause.trim());
    if (specifier.startsWith('.')) {
      relativeSpecifiers.push(specifier);
      if (!isTypeOnly) runtimeRelativeSpecifiers.push(specifier);
    } else if (specifier === '@retikz/core') {
      inspectCoreClause(kind, clause, coreViolations);
    }
  }

  return { coreViolations, relativeSpecifiers, runtimeRelativeSpecifiers };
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

    // 编译期类型存在性断言：新曲线契约、空间引导契约与 PlotLineageLowerResult 均经包根导出
    const sampleOptions: SampleCurveCommandsOptions = { samples: 8, fit: 'smooth', closed: false };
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
    expect(capability.projectGridLine?.({ role: 'x', coordinate: 0 })).toEqual(commands);
    expect(noOpGridCapability.projectGridLine).toBeNull();
    expect(lineageResult).toBeUndefined();
  });

  it('分层边界：shared / schemas / contract / providers / resolve 零 Core 场景树导入、严格单向依赖、零运行时环与新模块零类型环', () => {
    const allFiles = listTypeScriptFiles(SRC_ROOT);
    const knownFiles = new Set(allFiles);
    const layerOrder = ['shared', 'schemas', 'contract', 'providers', 'resolve', 'pipeline'] as const;
    const layerRank = new Map<string, number>(layerOrder.map((layer, index) => [layer, index]));
    const coreSceneViolations: Array<string> = [];
    const reverseLayerViolations: Array<string> = [];
    const runtimeGraph = new Map<string, Array<string>>();
    const allDepsGraph = new Map<string, Array<string>>();

    for (const file of allFiles) {
      const rel = relative(SRC_ROOT, file).replace(/\\/g, '/');
      const topLayer = rel.split('/')[0];
      const currentRank = layerRank.get(topLayer);
      if (currentRank === undefined) continue;

      const source = readFileSync(file, 'utf8');
      const { coreViolations, relativeSpecifiers, runtimeRelativeSpecifiers } = inspectSourceDependencies(source);

      // 1. pipeline 之下的全部层禁止导入或重导出 Core 场景树 IR（仅 contract/channel/define.ts 保留 ChannelWriters 开放写入面）
      if (topLayer !== 'pipeline' && rel !== 'contract/channel/define.ts' && coreViolations.length > 0) {
        coreSceneViolations.push(`${rel}: ${coreViolations.join(', ')}`);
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
        if (resolved !== null) resolvedAll.push(resolved);
      }
      for (const specifier of runtimeRelativeSpecifiers) {
        const resolved = resolveTsModulePath(file, specifier, knownFiles);
        if (resolved !== null) resolvedRuntime.push(resolved);
      }
      allDepsGraph.set(file, resolvedAll);
      runtimeGraph.set(file, resolvedRuntime);
    }

    const runtimeCycles = findDependencyCycles(runtimeGraph);
    const guardedPrefixes = ['shared/', 'schemas/', 'contract/', 'pipeline/path-commands.ts'];
    const guardedTypeCycles = findDependencyCycles(allDepsGraph).filter(cycle =>
      guardedPrefixes.some(prefix => cycle.includes(prefix)),
    );

    expect(coreSceneViolations).toEqual([]);
    expect(reverseLayerViolations).toEqual([]);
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
