import type {
  CompositeDefinition,
  CompositeLayoutContext,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  IRChild,
  IRPath,
  IRPathStyle,
  IRScope,
  InputPaintResolution,
  MergedScopeDefaults,
} from '@retikz/core';
import {
  RetikzCoreError,
  mergeGraphicStyle,
  resolveArrowRegistry,
  resolveGraphicOpacity,
  resolvePath,
  resolvePathRegistry,
  resolvePatternRegistry,
  resolveScopeInheritance,
  resolveThemeRegistry,
} from '@retikz/core';
import type { JsonObject, JsonValue } from '@retikz/foundation';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { BoundsRect, Position } from '@retikz/math';

import type { LaneDefinitionRegistries, LaneFoundationOutput } from '../../_lane';
import {
  layoutLaneFoundation,
  buildLaneFoundation,
  resolveLaneDefinitionOptions,
  resolveLaneFoundation,
} from '../../_lane';
import { selectDiagramPart, visualOf } from '../../_lane/foundation/flex';
import { RetikzLaneError, RetikzLaneErrorCode } from '../../errors';
import type { BranchDiagramDefinitionOptions, BranchLayoutDefinition, BranchLayoutOutput } from '../contract';
import { resolveBranchDiagram } from '../resolve';
import type { BranchDiagramArtifact, IRBranchDiagram } from '../schema';
import { executeBranchLayout } from './layout';

/** 预解析后的 Branch 编译期选项，避免在每次编译中重复构造 Lane 注册表 */
export type BranchCompileDefinitionOptions = Readonly<{
  laneOptions: LaneDefinitionRegistries;
}>;

const BUILTIN_PATH_REGISTRY = resolvePathRegistry();
const BUILTIN_ARROW_REGISTRY = resolveArrowRegistry();
const BUILTIN_PATTERN_REGISTRY = resolvePatternRegistry();
const BUILTIN_THEME_REGISTRY = resolveThemeRegistry();

const translateBounds = (bounds: Readonly<BoundsRect>, position: Readonly<Position>): BoundsRect => ({
  ...bounds,
  x: bounds.x + position[0],
  y: bounds.y + position[1],
});

const segmentIntersectsBounds = (
  start: Readonly<Position>,
  end: Readonly<Position>,
  bounds: Readonly<BoundsRect>,
): boolean => {
  const epsilon = 1e-6;
  const minX = bounds.x + epsilon;
  const maxX = bounds.x + bounds.width - epsilon;
  const minY = bounds.y + epsilon;
  const maxY = bounds.y + bounds.height - epsilon;
  if (minX >= maxX || minY >= maxY) return false;

  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  let tMin = 0;
  let tMax = 1;

  for (const [origin, delta, lower, upper] of [
    [start[0], dx, minX, maxX],
    [start[1], dy, minY, maxY],
  ] as const) {
    if (Math.abs(delta) <= 1e-12) {
      if (origin < lower || origin > upper) return false;
      continue;
    }
    const inv = 1 / delta;
    const t0 = (lower - origin) * inv;
    const t1 = (upper - origin) * inv;
    tMin = Math.max(tMin, Math.min(t0, t1));
    tMax = Math.min(tMax, Math.max(t0, t1));
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
};

const warnBranchSegmentOverlaps = (
  source: IRBranchDiagram,
  output: BranchLayoutOutput,
  measurements: ReadonlyArray<BranchNodeMeasurement>,
  positions: ReadonlyMap<string, BranchLayoutOutput['nodes'][number]>,
  warn: (code: string, message: string, path?: ReadonlyArray<string | number>) => void,
): void => {
  const placedMarkers = measurements.map(node => ({
    id: node.id,
    bounds: translateBounds(node.markerBounds, positions.get(node.id)!.position),
  }));

  for (const segment of output.segments) {
    const overlapped: Array<string> = [];

    for (const marker of placedMarkers) {
      if (marker.id === segment.source || marker.id === segment.target) continue;

      let hits = false;

      for (let index = 1; index < segment.points.length; index += 1) {
        if (segmentIntersectsBounds(segment.points[index - 1], segment.points[index], marker.bounds)) {
          hits = true;
          break;
        }
      }

      if (hits) overlapped.push(marker.id);
    }

    if (overlapped.length === 0) continue;

    const branchIndex = source.branches.findIndex(branch =>
      branch.nodes.some(
        (id, index) => index > 0 && branch.nodes[index - 1] === segment.source && id === segment.target,
      ),
    );
    warn(
      'BranchSegmentNodeOverlap',
      `Branch segment '${segment.source}' -> '${segment.target}' overlaps intermediate node(s): ${overlapped.join(', ')}.`,
      branchIndex >= 0 ? ['branches', branchIndex, 'nodes'] : ['branches'],
    );
  }
};

const normalizeSegmentStyle = (style: IRPathStyle | undefined): IRPathStyle => {
  if (style === undefined) return {};
  return Object.fromEntries(Object.entries(style).filter(([, value]: [string, unknown]) => value !== undefined));
};

const comparablePaint = (paint: InputPaintResolution | undefined): JsonValue => {
  if (paint === undefined) return null;
  if (typeof paint === 'string') return paint;
  return paint.spec;
};

const resolveMergedSegmentAppearance = (
  style: IRPathStyle | undefined,
  scopeDefaults: MergedScopeDefaults | undefined,
  mode: CompositeLayoutContext['theme']['mode'],
): JsonObject => {
  try {
    const { canonicalPath } = resolvePath(
      { type: 'path', ...(style === undefined ? {} : { style }) },
      {
        rootFontSize: 16,
        isInlineMathEnabled: false,
        scopeDefaults,
        mode,
        pathRegistry: BUILTIN_PATH_REGISTRY,
        arrowRegistry: BUILTIN_ARROW_REGISTRY,
        patternRegistry: BUILTIN_PATTERN_REGISTRY,
        round: value => value,
      },
    );
    return {
      fill: comparablePaint(canonicalPath.fill),
      stroke: comparablePaint(canonicalPath.stroke),
      strokeWidth: canonicalPath.strokeWidth,
      isStrokeEnabled: canonicalPath.isStrokeEnabled,
      fillRule: canonicalPath.fillRule,
      dashPattern: [...canonicalPath.dashPattern],
      dashOffset: canonicalPath.dashOffset,
      lineCap: canonicalPath.lineCap,
      lineJoin: canonicalPath.lineJoin,
      blendMode: canonicalPath.blendMode,
      opacity: canonicalPath.opacity,
      fillOpacity: canonicalPath.fillOpacity,
      strokeOpacity: canonicalPath.strokeOpacity,
      shadow: canonicalPath.shadow ?? null,
    };
  } catch (error) {
    if (!(error instanceof RetikzCoreError)) throw error;
    const merged = mergeGraphicStyle<IRPathStyle>(scopeDefaults?.path?.style, style);
    const opacity = resolveGraphicOpacity(merged.opacity);
    return {
      fill: merged.fill ?? null,
      stroke: merged.stroke ?? merged.color ?? null,
      strokeWidth: merged.strokeWidth ?? 1,
      isStrokeEnabled: merged.stroke !== undefined || merged.strokeWidth !== undefined,
      fillRule: merged.fillRule ?? 'nonzero',
      dashPattern: merged.dashPattern === undefined ? [] : [...merged.dashPattern],
      dashOffset: merged.dashOffset ?? 0,
      lineCap: merged.lineCap ?? 'butt',
      lineJoin: merged.lineJoin ?? 'miter',
      blendMode: merged.blendMode ?? 'normal',
      opacity: opacity.opacity ?? 1,
      fillOpacity: opacity.fillOpacity ?? 1,
      strokeOpacity: opacity.strokeOpacity ?? 1,
      shadow: merged.shadow ?? null,
    };
  }
};

/** 将原始 Branch 选项预解析为编译期复用的 Lane 选项 */
export const resolveBranchCompileOptions = (
  options: BranchDiagramDefinitionOptions,
): BranchCompileDefinitionOptions => ({
  laneOptions: resolveLaneDefinitionOptions(options),
});

type BranchNodeMeasurement = {
  id: string;
  markerBounds: Readonly<BoundsRect>;
  visualBounds: Readonly<BoundsRect>;
};

type BranchOutputData = {
  bounds: Readonly<BoundsRect>;
  output: BranchLayoutOutput;
  measurements: Array<BranchNodeMeasurement>;
  positions: Map<string, BranchLayoutOutput['nodes'][number]>;
  definitionName: string;
};

type BranchOutput = LaneFoundationOutput<BranchOutputData>;

/** 求解分支图布局：依次执行拓扑解析、节点测量、布局求解、路径物化与外框布局。测量、共享段样式冲突、布局违约或物化失败时抛出 `RetikzLaneError` */
export const layoutBranchDiagram = (
  source: IRBranchDiagram,
  request: CompositeLayoutRequest,
  context: CompositeLayoutContext,
  definition: BranchLayoutDefinition,
  options: BranchDiagramDefinitionOptions | BranchCompileDefinitionOptions,
): CompositeLayoutResult<BranchOutput> => {
  context = context.withScope(source);
  const resolvedOptions = 'laneOptions' in options ? options : resolveBranchCompileOptions(options);
  const diagram = resolveBranchDiagram(source);
  const measurements = diagram.nodes.map(node => {
    try {
      const selected = selectDiagramPart(context, 'node:' + node.id, node);
      return {
        id: node.id,
        markerBounds: context.getAllocationBounds(selected),
        visualBounds: visualOf(context, selected),
      };
    } catch (cause) {
      if (cause instanceof RetikzLaneError) throw cause;
      throw new RetikzLaneError({
        code: RetikzLaneErrorCode.BranchMeasurementFailed,
        message: `Cannot measure Branch node '${node.id}'.`,
        details: {
          stage: 'measure',
          path: ['nodes', source.nodes.findIndex(value => value.id === node.id)],
          relatedIds: [node.id],
        },
        cause,
      });
    }
  });

  const scopeDefaults =
    source.defaults === undefined
      ? undefined
      : resolveScopeInheritance({ defaults: source.defaults }, BUILTIN_THEME_REGISTRY).defaults;
  const segmentStyles = new Map<string, { style: IRPathStyle; appearance: JsonObject }>();

  for (const [branchIndex, branch] of source.branches.entries())
    for (let index = 1; index < branch.nodes.length; index += 1) {
      const sourceId = branch.nodes[index - 1];
      const targetId = branch.nodes[index];
      const normalizedStyle = normalizeSegmentStyle(branch.style);
      const appearance = resolveMergedSegmentAppearance(branch.style, scopeDefaults, context.theme.mode);
      const key = JSON.stringify([sourceId, targetId]);
      const previous = segmentStyles.get(key);
      if (previous === undefined) {
        segmentStyles.set(key, { style: normalizedStyle, appearance });
        continue;
      }

      if (!isJsonStructurallyEqual(previous.appearance, appearance))
        throw new RetikzLaneError({
          code: RetikzLaneErrorCode.BranchSharedStyleConflict,
          message: 'Shared Branch segment has conflicting effective appearances.',
          details: { path: ['branches', branchIndex, 'style'], relatedIds: [sourceId, targetId] },
        });
    }

  const output = executeBranchLayout(definition, {
    layout: diagram.layout,
    nodes: measurements,
    branches: source.branches.map(({ id, nodes }) => ({ id, nodes })),
    mainBranch: source.mainBranch,
  });
  const positions = new Map(output.nodes.map(node => [node.id, node]));
  const children: Array<IRChild> = diagram.nodes.map(node => ({
    ...node,
    position: [...positions.get(node.id)!.position] as Position,
  }));

  for (const segment of output.segments) {
    const style = segmentStyles.get(JSON.stringify([segment.source, segment.target]))?.style ?? {};
    const path: IRPath = {
      type: 'path',
      cornerRadius: segment.cornerRadius,
      ...(Object.keys(style).length === 0 ? {} : { style }),
      children: [
        { type: 'step', kind: 'move', to: { id: segment.source } },
        ...segment.points
          .slice(1, -1)
          .map(point => ({ type: 'step' as const, kind: 'line' as const, to: [...point] as Position })),
        { type: 'step', kind: 'line', to: { id: segment.target } },
      ],
    };
    children.push(path);
  }

  const drawing: IRScope = { type: 'scope', children };
  const resolution = resolveLaneFoundation(source, { ...resolvedOptions.laneOptions, theme: context.theme });

  try {
    const selected = selectDiagramPart(context, 'drawing', drawing);
    const bounds = visualOf(context, selected);
    return layoutLaneFoundation({
      resolution,
      drawing,
      selected,
      context,
      request,
      data: { bounds, output, measurements, positions, definitionName: definition.name },
      normalize: bounds,
    });
  } catch (cause) {
    if (cause instanceof RetikzLaneError) throw cause;
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.BranchMaterializationFailed,
      message: 'Branch drawing or Foundation could not be materialized.',
      details: { stage: 'materialize', path: [] },
      cause,
    });
  }
};

/** 按分支图选定布局组装最终外框作用域并在开启产物收集时生成 `BranchDiagramArtifact` */
export const composeBranchDiagram: CompositeDefinition<
  IRBranchDiagram,
  IRBranchDiagram,
  BranchOutput,
  string,
  string,
  BranchDiagramArtifact
>['compose'] = (source, { outputInput }, context) => {
  try {
    const { bounds, output, measurements, positions, definitionName } = outputInput.data;
    warnBranchSegmentOverlaps(source, output, measurements, positions, (code, message, path) =>
      context.warn(code, message, path),
    );
    const foundation = buildLaneFoundation(outputInput.panel, context);
    let artifact: BranchDiagramArtifact | undefined;
    if (context.shouldCaptureArtifacts) {
      if (
        foundation.drawingOffset === undefined ||
        foundation.regions === undefined ||
        foundation.visualBounds === undefined
      ) {
        throw new RetikzLaneError({
          code: RetikzLaneErrorCode.BranchMaterializationFailed,
          message: 'Branch Foundation returned no placement regions.',
          details: { stage: 'materialize', path: [] },
        });
      }
      const offset: Position = [foundation.drawingOffset[0] - bounds.x, foundation.drawingOffset[1] - bounds.y];
      const translated = (position: Readonly<Position>): Position => [position[0] + offset[0], position[1] + offset[1]];
      const segmentIndexes = new Map(
        output.segments.map((segment, index) => [JSON.stringify([segment.source, segment.target]), index]),
      );

      artifact = {
        layout: { definition: definitionName },
        frame: { allocationBounds: foundation.allocationBounds, visualBounds: foundation.visualBounds },
        regions: foundation.regions,
        nodes: measurements.map(node => {
          const placed = positions.get(node.id)!;
          const position = translated(placed.position);
          return {
            id: node.id,
            position,
            lane: placed.lane,
            markerBounds: translateBounds(node.markerBounds, position),
            visualBounds: translateBounds(node.visualBounds, position),
          };
        }),
        segments: output.segments.map(segment => ({ ...segment, points: segment.points.map(translated) })),
        branches: source.branches.map(branch => ({
          id: branch.id,
          segments: branch.nodes
            .slice(1)
            .map((target, index) => segmentIndexes.get(JSON.stringify([branch.nodes[index], target]))!),
        })),
      };
    }

    const {
      namespace: _namespace,
      type: _type,
      nodes: _nodes,
      branches: _branches,
      mainBranch: _mainBranch,
      layout: _layout,
      presentation: _presentation,
      frame: _frame,
      defaultLane: _defaults,
      ...scope
    } = source;

    return {
      children: [context.createScope(scope, foundation.children)],
      ...(artifact === undefined ? {} : { artifact }),
    };
  } catch (cause) {
    if (cause instanceof RetikzLaneError) throw cause;
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.BranchMaterializationFailed,
      message: 'Branch drawing or Foundation could not be materialized.',
      details: { stage: 'materialize', path: [] },
      cause,
    });
  }
};
