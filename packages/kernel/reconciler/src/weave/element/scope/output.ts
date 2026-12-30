import type { IRScope, CompiledScope } from '@retikz/core';
import { projectScopeCompileLayouts } from '@retikz/core';

import { emitScopeGroup, projectScopeChildAllocationsAndGuides, projectScopeChildBounds } from '../../../execute';
import type {
  CompileOwnerKey,
  CompileRuntime,
  SubtreeCompileFrame,
  SubtreeCompileState,
  TreeOutputState,
} from '../../../execute';

/** 只组装已完成 Scope 的绘制、边界和布局贡献，不解析、比较或执行其后代 */
export const assembleWeaveScopeOutput = (
  execution: { runtime: CompileRuntime; output: TreeOutputState; frame: SubtreeCompileFrame },
  scope: {
    own: Omit<IRScope, 'children'>;
    compiled: CompiledScope;
    children: SubtreeCompileState;
    owner?: CompileOwnerKey;
  },
): void => {
  const { runtime, output, frame } = execution;
  const { own, compiled, children, owner } = scope;
  const transforms = compiled.layout.overall.transforms;
  const paintOnly = frame.context.paintOnly || own.paintOnly;
  const clipRef = emitScopeGroup(runtime, output, compiled, {
    paintOnly: paintOnly === true ? true : undefined,
    pointerEvents: own.pointerEvents ?? frame.context.pointerEvents,
    scopePrimitives: children.primitives,
    frame,
    semanticOwner: owner,
  });
  const intrinsic = { shape: compiled.shape, boundary: compiled.boundary, geometry: compiled.layout.overall.geometry };
  if ((!paintOnly && !frame.context.skipGeometries) || frame.context.collectPaintGeometry) {
    for (const geometry of projectScopeCompileLayouts(own, intrinsic, children.geometries, transforms))
      frame.state.geometries.push(geometry);
  }
  if (paintOnly) return;
  for (const artifact of children.artifacts) frame.state.artifacts.push(artifact);
  projectScopeChildAllocationsAndGuides(runtime, frame, children, transforms);
  projectScopeChildBounds(runtime, frame, children.bounds, transforms, clipRef);
};
