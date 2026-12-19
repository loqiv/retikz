import type { IRScope, CompiledScope } from '@retikz/core';
import { projectScopeCompileLayouts, projectScopeOutputBounds } from '@retikz/core';

import { emitScopeGroup, filterUnambiguousAlignmentGuides, transformAlignmentGuides } from '../../../execute';
import type {
  CompileOwnerKey,
  CompileRuntime,
  SubtreeCompileRuntime,
  SubtreeCompileState,
  TreeOutputState,
} from '../../../execute';

/** 只组装已完成 Scope 的绘制、边界和布局贡献，不解析、比较或执行其后代 */
export const assembleWeaveScopeOutput = (
  env: { runtime: CompileRuntime; output: TreeOutputState; frame: SubtreeCompileRuntime },
  scope: {
    own: Omit<IRScope, 'children'>;
    compiled: CompiledScope;
    children: SubtreeCompileState;
    owner?: CompileOwnerKey;
  },
): void => {
  const { runtime, output, frame } = env;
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
  const composer = runtime.state.execution.scopeTransformComposer;
  const intrinsic = { shape: compiled.shape, boundary: compiled.boundary, geometry: compiled.layout.overall.geometry };
  if ((!paintOnly && !frame.context.skipGeometries) || frame.context.collectPaintGeometry)
    frame.state.geometries.push(...projectScopeCompileLayouts(own, intrinsic, children.geometries, transforms));
  if (paintOnly) return;
  frame.state.artifacts.push(...children.artifacts);
  if (frame.context.layout?.shouldSkipAllocation !== true && children.allocations.length > 0) {
    const hasTransforms = transforms.length > 0;
    for (const allocation of children.allocations) {
      if (allocation.shouldSkipAllocation) continue;
      frame.state.allocations.push({
        boundsPoints: hasTransforms
          ? allocation.boundsPoints.map(point => composer.apply(point, transforms))
          : allocation.boundsPoints,
        shouldSkipAllocation: frame.context.layout?.shouldSkipAllocation,
      });
    }
  }
  if (children.alignmentGuides.length > 0) {
    const guides = transformAlignmentGuides(
      filterUnambiguousAlignmentGuides(children.alignmentGuides),
      transforms,
      chain => composer.compose(chain),
    );
    if (guides !== undefined) frame.state.alignmentGuides.push(...guides);
  }
  if (frame.context.skipBounds || children.bounds.length === 0) return;
  if (clipRef === undefined && transforms.length === 0 && !children.bounds.some(item => item.isDecoration)) {
    frame.state.bounds.push(...children.bounds);
    return;
  }
  frame.state.bounds.push(
    ...projectScopeOutputBounds(
      children.bounds,
      { type: 'group', transforms, ...(clipRef === undefined ? {} : { clipRef }) },
      { paints: [], clips: clipRef === undefined ? [] : runtime.state.workspace.clipRegistry.getResources() },
    ),
  );
};
