import type {
  CompositeCompileContext,
  CompositeCompileResult,
  IRChild,
  IRPath,
  IRPathStyle,
  IRScope,
  InputPaintResolution,
  LayoutChildResult,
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
import { intrinsicLayoutProposal, requireLayoutProbe } from '@retikz/layout';
import type { BoundsRect, Position } from '@retikz/math';

import type { LaneDefinitionRegistries } from '../../_lane';
import { composeLaneFoundation, resolveLaneDefinitionOptions, resolveLaneFoundation } from '../../_lane';
import { RetikzLaneError, RetikzLaneErrorCode } from '../../errors';
import type { BranchDiagramDefinitionOptions, BranchLayoutDefinition } from '../contract';
import { resolveBranchDiagram } from '../resolve';
import type { BranchDiagramArtifact, IRBranchDiagram } from '../schema';
import { executeBranchLayout } from './layout';

/** 预解析后的 Branch 编译期选项，避免在每次编译中重复构造 Lane 注册表 */
export type BranchCompileDefinitionOptions = Readonly<{
  laneOptions: LaneDefinitionRegistries;
}>;

const DEFAULT_PATH_REGISTRY = resolvePathRegistry();
const DEFAULT_ARROW_REGISTRY = resolveArrowRegistry();
const DEFAULT_PATTERN_REGISTRY = resolvePatternRegistry();
const DEFAULT_THEME_REGISTRY = resolveThemeRegistry();

const translateBounds = (bounds: Readonly<BoundsRect>, position: Readonly<Position>): BoundsRect => ({
  ...bounds,
  x: bounds.x + position[0],
  y: bounds.y + position[1],
});

const normalizeSegmentStyle = (style: IRPathStyle | undefined): IRPathStyle => {
  if (style === undefined) return {};
  return Object.fromEntries(Object.entries(style).filter(([, value]: [string, unknown]) => value !== undefined));
};

const comparablePaint = (paint: InputPaintResolution | undefined): JsonValue => {
  if (paint === undefined) return null;
  if (typeof paint === 'string') return paint;
  return paint.spec;
};

const resolveEffectiveSegmentAppearance = (
  style: IRPathStyle | undefined,
  scopeDefaults: MergedScopeDefaults | undefined,
  mode: CompositeCompileContext['theme']['mode'],
): JsonObject => {
  try {
    const { canonicalPath } = resolvePath(
      { type: 'path', ...(style === undefined ? {} : { style }) },
      {
        rootFontSize: 16,
        isInlineMathEnabled: false,
        scopeDefaults,
        mode,
        pathRegistry: DEFAULT_PATH_REGISTRY,
        arrowRegistry: DEFAULT_ARROW_REGISTRY,
        patternRegistry: DEFAULT_PATTERN_REGISTRY,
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

/**
 * 编译分支图：依次执行拓扑解析、节点尺寸测量、布局求解、路径物化、外框装配与布局产物生成
 * @param source 分支图 IR
 * @param context 当前复合组件编译上下文
 * @param definition 选定的 Branch 布局定义
 * @param options 合并后的 Lane 扩展选项（或预解析结果）
 * @returns 包含最终渲染子树、外框分配边界与 `BranchDiagramArtifact` 的编译结果
 * @throws {RetikzLaneError} 测量失败、共享连接段样式冲突、布局输出违约或物化失败时抛出对应错误码
 */
export const compileBranchDiagram = (
  source: IRBranchDiagram,
  context: CompositeCompileContext,
  definition: BranchLayoutDefinition,
  options: BranchDiagramDefinitionOptions | BranchCompileDefinitionOptions,
): CompositeCompileResult<BranchDiagramArtifact> => {
  context = context.withScope(source);
  const resolvedOptions = 'laneOptions' in options ? options : resolveBranchCompileOptions(options);
  const diagram = resolveBranchDiagram(source);
  const measurements = diagram.nodes.map(node => {
    try {
      const probe = requireLayoutProbe(context, node, intrinsicLayoutProposal('natural'));
      return { id: node.id, markerBounds: probe.allocationBounds, visualBounds: probe.visualBounds };
    } catch (cause) {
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
      : resolveScopeInheritance({ defaults: source.defaults }, DEFAULT_THEME_REGISTRY).defaults;
  const segmentStyles = new Map<string, { style: IRPathStyle; appearance: JsonObject }>();

  for (const [branchIndex, branch] of source.branches.entries())
    for (let index = 1; index < branch.nodes.length; index += 1) {
      const sourceId = branch.nodes[index - 1];
      const targetId = branch.nodes[index];
      const normalizedStyle = normalizeSegmentStyle(branch.style);
      const appearance = resolveEffectiveSegmentAppearance(branch.style, scopeDefaults, context.theme.mode);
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
  const isContribution = context.evaluation.kind === 'contribution';

  try {
    const probe = requireLayoutProbe(context, drawing, intrinsicLayoutProposal('natural'));
    const bounds = probe.visualBounds;
    const normalizedBounds: BoundsRect = { x: 0, y: 0, width: bounds.width, height: bounds.height };
    const normalizedProbe: LayoutChildResult = {
      allocationBounds: normalizedBounds,
      visualBounds: normalizedBounds,
      slotSize: { width: bounds.width, height: bounds.height },
      replay: probe.replay,
    };
    const replayDrawing = isContribution
      ? undefined
      : (replayContext: CompositeCompileContext, wrapper?: Parameters<CompositeCompileContext['replay']>[1]) => {
          const translatedDrawing = replayContext.createScope(
            { transforms: [{ kind: 'translate', x: -bounds.x, y: -bounds.y }] },
            [replayContext.replay(probe)],
          );
          if (wrapper === undefined) return translatedDrawing;
          const wrapperProps: Omit<IRScope, 'type' | 'children'> = {
            ...(wrapper.transforms === undefined ? {} : { transforms: [...wrapper.transforms] }),
            ...(wrapper.clip === undefined ? {} : { clip: wrapper.clip }),
          };
          return wrapperProps.transforms === undefined && wrapperProps.clip === undefined
            ? translatedDrawing
            : replayContext.createScope(wrapperProps, [translatedDrawing]);
        };

    const foundation = composeLaneFoundation(
      resolveLaneFoundation(source, { ...resolvedOptions.laneOptions, theme: context.theme }),
      {
        probe: normalizedProbe,
        ...(replayDrawing === undefined ? {} : { replayOutput: replayDrawing }),
      },
      context,
    );
    if (isContribution) {
      return {
        allocationBounds: foundation.allocationBounds,
        children: [],
      };
    }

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
        layout: { definition: definition.name },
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
      allocationBounds: foundation.allocationBounds,
      children: [context.createScope(scope, foundation.children)],
      ...(artifact === undefined ? {} : { artifact }),
    };
  } catch (cause) {
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.BranchMaterializationFailed,
      message: 'Branch drawing or Foundation could not be materialized.',
      details: { stage: 'materialize', path: [] },
      cause,
    });
  }
};
