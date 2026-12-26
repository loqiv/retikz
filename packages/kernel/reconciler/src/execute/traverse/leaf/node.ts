import type {
  LayoutAlignmentGuide,
  IRNode,
  CanonicalNode,
  CanonicalScopeInheritance,
  CompiledNode,
  NodeCompileContext,
  NodeResolveContext,
} from '@retikz/core';
import {
  layoutNodeBody,
  compileNode,
  projectLayoutWithTransform,
  projectNodeGeometry,
  resolveNode,
} from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';

import type { CompileOwnerKey } from '../../provenance';
import type { CompileRuntime } from '../../runtime';
import { createCompileChildPath } from '../../shared';
import type { ChildCompileContext, TreeExecutionHost } from '../_shared';
import { applyPrimitiveParticipation, createTreePositionContext, recordPrimitiveZIndex } from '../_shared';
import type { SubtreeCompileContext, SubtreeCompileRuntime } from '../subtree';
import { findNodeMeasurement } from './measurement';

/** 装配已完成 Node 所需的声明、路径与来源归属 */
export type NodeAssemblyTarget = {
  /** 源 Node IR */
  ir: IRNode;
  /** Node 的结构化 IR 路径 */
  irPath: PropertyPath;
  /** 语义归属标识（开启来源追踪时提供） */
  semanticOwner?: CompileOwnerKey;
};

/** 发布已完成的 Node 产物，不选择计算或缓存 */
export const assembleNode = (
  { runtime, output: outputState }: TreeExecutionHost,
  { ir, irPath: nodeIrPath, semanticOwner }: NodeAssemblyTarget,
  frame: SubtreeCompileRuntime,
  compiled: CompiledNode,
): void => {
  const {
    state: { primitives, geometries, bounds },
  } = frame;
  const output = compiled.emit.overall;
  const paintOnly = frame.context.paintOnly || ir.paintOnly;
  const visible = applyPrimitiveParticipation(
    output.primitives,
    paintOnly === true ? true : undefined,
    ir.pointerEvents ?? frame.context.pointerEvents,
  );
  const emittedPrimitives = runtime.state.execution.provenanceTracker?.materializePrimitives(visible) ?? visible;
  if (semanticOwner !== undefined) {
    runtime.state.execution.provenanceTracker?.recordPrimitives(emittedPrimitives, semanticOwner, 'node');
  }

  for (const prim of emittedPrimitives) {
    primitives.push(prim);
    if (ir.zIndex !== undefined) recordPrimitiveZIndex(outputState, prim, ir.zIndex);
  }

  if (paintOnly) {
    if (frame.context.collectPaintGeometry) geometries.push(projectNodeGeometry(compiled));
    return;
  }
  if (!frame.context.skipBounds) bounds.push(...output.bounds);
  publishNodeLayout(runtime, ir, nodeIrPath, frame, {
    nodeGeometry: projectNodeGeometry(compiled),
    allocationPoints: compiled.layout.allocationPoints,
    alignmentGuides: compiled.alignmentGuides,
  });
};

type NodeLayoutPublication = {
  nodeGeometry: ReturnType<typeof projectNodeGeometry>;
  allocationPoints: CompiledNode['layout']['allocationPoints'];
  alignmentGuides?: ReadonlyArray<LayoutAlignmentGuide>;
};

/** 局部几何与最终布局使用同一名称、占位及辅助线发布逻辑 */
const publishNodeLayout = (
  runtime: CompileRuntime,
  ir: Pick<IRNode, 'id' | 'aliasIds'>,
  nodeIrPath: PropertyPath,
  frame: SubtreeCompileRuntime,
  publication: NodeLayoutPublication,
) => {
  const { nodeGeometry, allocationPoints, alignmentGuides: nodeAlignmentGuides } = publication;
  const {
    context: { transformChains, layout },
    state: { geometries, publications, allocations, alignmentGuides },
  } = frame;

  const boundaryState = runtime.state.workspace.boundaryStore.getOrCreateState(nodeGeometry.shape);
  boundaryState.irPath = nodeIrPath;
  boundaryState.warn = (code, message) =>
    runtime.state.workspace.diagnosticCollector.collect({ code, message, path: nodeIrPath });
  if (ir.id) {
    const globalLayout = projectLayoutWithTransform(
      nodeGeometry,
      runtime.state.execution.scopeTransformComposer.compose(transformChains),
    );
    runtime.state.execution.namespaceStack.register(ir.id, {
      geometry: globalLayout,
      irPath: [...nodeIrPath, 'id'],
    });
    ir.aliasIds?.forEach((id, aliasIndex) =>
      runtime.state.execution.namespaceStack.register(id, {
        geometry: globalLayout,
        irPath: [...nodeIrPath, 'aliasIds', aliasIndex],
      }),
    );
    publications.push(globalLayout);
  }

  if (layout?.shouldSkipAllocation !== true) {
    allocations.push({
      boundsPoints: allocationPoints,
      shouldSkipAllocation: layout?.shouldSkipAllocation,
    });
  }

  if (nodeAlignmentGuides !== undefined) {
    alignmentGuides.push(...nodeAlignmentGuides);
  }

  if (!frame.context.skipGeometries) geometries.push(nodeGeometry);
};

/** 创建全量与增量共用的 Node 确定化上下文 */
export const createNodeResolveContext = (
  runtime: CompileRuntime,
  irPath: PropertyPath,
  inheritance: CanonicalScopeInheritance,
): NodeResolveContext => ({
  ...runtime.context.registries,
  ...runtime.context.layout,
  isInlineMathEnabled: runtime.context.host.lowerTex !== undefined,
  scopeDefaults: inheritance.defaults,
  mode: inheritance.theme.mode,
  irPath,
  warn: (code, message, path = irPath) => runtime.state.workspace.diagnosticCollector.collect({ code, message, path }),
});

/** 创建 Node 计算上下文，不选择缓存 */
export const createNodeCompileContext = (
  runtime: CompileRuntime,
  shape: CanonicalNode['shape'],
  irPath: PropertyPath,
  context: Pick<SubtreeCompileContext, 'transformChains' | 'layout'>,
): NodeCompileContext => {
  const warn = (code: string, message: string, path: PropertyPath = irPath): void =>
    runtime.state.workspace.diagnosticCollector.collect({ code, message, path });
  const boundaryState = runtime.state.workspace.boundaryStore.getOrCreateState(shape);
  boundaryState.warn = warn;
  boundaryState.irPath = irPath;
  return {
    round: runtime.context.layout.round,
    registerClipPath: runtime.state.workspace.clipRegistry.registerPath,
    registerPaint: runtime.state.workspace.paintRegistry.register,
    irPath,
    measureText: runtime.context.host.measureText,
    boundaryState,
    positionContext: createTreePositionContext(runtime, context.transformChains),
    composedTransform: runtime.state.execution.scopeTransformComposer.compose(context.transformChains),
    scopeChain: context.transformChains,
    allocationWidthProposal: context.layout?.childProposal?.x,
    texLowering: { lowerTex: runtime.context.host.lowerTex, warn },
    warn,
  };
};

/** 布局并 emit node，同时注册 id、收集边界点和父 scope layout 输入 */
export const visitNode = (
  host: TreeExecutionHost,
  ir: IRNode,
  frame: SubtreeCompileRuntime,
  site: ChildCompileContext,
): void => {
  const { runtime, output: outputState } = host;
  const { index, occurrence, semanticOwner } = site;
  const nodeIrPath = createCompileChildPath(frame.context.pathPrefix, index);
  if (runtime.context.layoutOnly !== undefined) {
    if (ir.paintOnly || frame.context.paintOnly) return;
    const canon = resolveNode(ir, createNodeResolveContext(runtime, nodeIrPath, frame.context.inheritance));
    const context = createNodeCompileContext(runtime, canon.shape, nodeIrPath, frame.context);
    const cached = findNodeMeasurement(runtime, ir, frame.context.inheritance, frame.context.layout?.childProposal);
    const { layout, alignmentGuides } = layoutNodeBody(canon, context, cached?.layout);
    const { textWidth: width, textHeight: height } = layout.content;
    const geometry = { ...layout.placement, margin: canon.layout.margin, contentSize: { width, height } };
    publishNodeLayout(runtime, ir, nodeIrPath, frame, {
      nodeGeometry: { shape: canon.shape, boundary: canon.boundary, geometry },
      allocationPoints: layout.allocationPoints,
      alignmentGuides,
    });
    return;
  }
  const compileDirectly = () => {
    const canon = resolveNode(ir, createNodeResolveContext(runtime, nodeIrPath, frame.context.inheritance));
    const measured = findNodeMeasurement(runtime, ir, frame.context.inheritance, frame.context.layout?.childProposal);
    return compileNode(canon, createNodeCompileContext(runtime, canon.shape, nodeIrPath, frame.context), measured);
  };
  // 生成 Node 按出现位置核对解析与编译记录；复用的产物仍由本轮装配
  const compiled = outputState.compositeDispatcher
    ? outputState.compositeDispatcher.node(runtime, occurrence, ir, nodeIrPath, frame.context)
    : compileDirectly();
  assembleNode(host, { ir, irPath: nodeIrPath, semanticOwner }, frame, compiled);
};
