import type {
  CompositeCompileContext,
  CompositeCompileResult,
  IRChild,
  IRPathBase,
  IRScope,
  LayoutChildResult,
} from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { GraphDefinitionRegistries, IRGraphRelation } from '@retikz/graph';
import { lowerRelation, resolveGraphDefinitionOptions, resolveRelation, resolveRelationDrawing } from '@retikz/graph';
import { intrinsicLayoutProposal, requireLayoutProbe } from '@retikz/layout';
import type { BoundsRect, Position } from '@retikz/math';

import type { DiagramDefinitionRegistries } from '../../_diagram';
import { composeDiagramFoundation, resolveDiagramDefinitionOptions, resolveDiagramFoundation } from '../../_diagram';
import { RetikzDiagramError, RetikzDiagramErrorCode } from '../../errors';
import type { BranchDiagramDefinitionOptions, BranchLayoutDefinition } from '../contract';
import { resolveBranchDiagram } from '../resolve';
import type { BranchDiagramArtifact, IRBranchDiagram } from '../schema';
import { executeBranchLayout } from './layout';

/** 预解析后的 Branch 编译期选项，避免在每次编译中重复构造 Graph 与 Diagram 注册表 */
export type BranchCompileDefinitionOptions = Readonly<{
  graphOptions: GraphDefinitionRegistries;
  diagramOptions: DiagramDefinitionRegistries;
}>;

const translateBounds = (bounds: Readonly<BoundsRect>, position: Readonly<Position>): BoundsRect => ({
  ...bounds,
  x: bounds.x + position[0],
  y: bounds.y + position[1],
});

/** 将原始 Branch 选项预解析为编译期复用的 Graph 与 Diagram 选项 */
export const resolveBranchCompileOptions = (
  options: BranchDiagramDefinitionOptions,
): BranchCompileDefinitionOptions => ({
  graphOptions: resolveGraphDefinitionOptions(options),
  diagramOptions: resolveDiagramDefinitionOptions(options),
});

/**
 * 编译分支图：依次执行拓扑解析、节点尺寸测量、布局求解、关系路由物化、外框装配与布局产物生成
 * @param source 分支图 IR
 * @param context 当前复合组件编译上下文
 * @param definition 选定的 Branch 布局定义
 * @param options 合并后的 Graph 与 Diagram 扩展选项（或预解析结果）
 * @returns 包含最终渲染子树、外框分配边界与 `BranchDiagramArtifact` 的编译结果
 * @throws {RetikzDiagramError} 测量失败、共享连接段样式冲突、布局输出违约或物化失败时抛出对应错误码
 */
export const compileBranchDiagram = (
  source: IRBranchDiagram,
  context: CompositeCompileContext,
  definition: BranchLayoutDefinition,
  options: BranchDiagramDefinitionOptions | BranchCompileDefinitionOptions,
): CompositeCompileResult<BranchDiagramArtifact> => {
  context = context.withScope(source);
  const resolvedOptions = 'graphOptions' in options ? options : resolveBranchCompileOptions(options);
  const diagram = resolveBranchDiagram(source);
  const measurements = diagram.nodes.map(node => {
    try {
      const probe = requireLayoutProbe(context, node, intrinsicLayoutProposal('natural'));
      return { id: node.id, markerBounds: probe.allocationBounds, visualBounds: probe.visualBounds };
    } catch (cause) {
      throw new RetikzDiagramError({
        code: RetikzDiagramErrorCode.BranchMeasurementFailed,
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
  const resolveEffectiveAppearance = (relation: IRGraphRelation): Pick<IRPathBase, 'style' | 'arrow'> => {
    const canonical = resolveRelation(relation, resolvedOptions.graphOptions);
    const drawing = resolveRelationDrawing(canonical, { ...resolvedOptions.graphOptions, theme: context.theme });
    const { style, arrow } = lowerRelation(canonical, drawing.structure, drawing.appearance);
    return { style, arrow };
  };
  const relations = new Map<string, { source: IRGraphRelation; appearance?: Pick<IRPathBase, 'style' | 'arrow'> }>();

  for (const [branchIndex, branch] of source.branches.entries())
    for (let index = 1; index < branch.nodes.length; index += 1) {
      const sourceId = branch.nodes[index - 1];
      const targetId = branch.nodes[index];
      const relation: IRGraphRelation = {
        namespace: 'graph',
        type: 'relation',
        role: 'association',
        direction: 'none',
        source: { id: sourceId },
        target: { id: targetId },
        ...(branch.style === undefined ? {} : { style: branch.style }),
      };
      const key = JSON.stringify([sourceId, targetId]);
      const previous = relations.get(key);
      if (previous === undefined) {
        relations.set(key, { source: relation });
        continue;
      }

      if (previous.source.style === relation.style || isJsonStructurallyEqual(previous.source.style, relation.style)) {
        continue;
      }

      previous.appearance ??= resolveEffectiveAppearance(previous.source);
      const appearance = resolveEffectiveAppearance(relation);
      if (!isJsonStructurallyEqual(previous.appearance, appearance))
        throw new RetikzDiagramError({
          code: RetikzDiagramErrorCode.BranchSharedStyleConflict,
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
    const relation = relations.get(JSON.stringify([segment.source, segment.target]))!.source;
    children.push({
      ...relation,
      cornerRadius: segment.cornerRadius,
      route: [
        { type: 'step', kind: 'move', to: relation.source },
        ...segment.points
          .slice(1, -1)
          .map(point => ({ type: 'step' as const, kind: 'line' as const, to: [...point] as Position })),
        { type: 'step', kind: 'line', to: relation.target },
      ],
    });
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

    const foundation = composeDiagramFoundation(
      resolveDiagramFoundation(source, { ...resolvedOptions.diagramOptions, theme: context.theme }),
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
        throw new RetikzDiagramError({
          code: RetikzDiagramErrorCode.BranchMaterializationFailed,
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
      defaultDiagram: _defaults,
      ...scope
    } = source;

    return {
      allocationBounds: foundation.allocationBounds,
      children: [context.createScope(scope, foundation.children)],
      ...(artifact === undefined ? {} : { artifact }),
    };
  } catch (cause) {
    throw new RetikzDiagramError({
      code: RetikzDiagramErrorCode.BranchMaterializationFailed,
      message: 'Branch drawing or Foundation could not be materialized.',
      details: { stage: 'materialize', path: [] },
      cause,
    });
  }
};
