import { resolveCoordinate, resolveDefaultPositionDistance, compileCoordinate } from '@retikz/core';
import type { CanonicalCoordinate, CanonicalScopeInheritance, CompiledCoordinate, IRCoordinate } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';

import type { CompileRuntime } from '../../runtime';
import { buildCompileChildPath } from '../../shared';
import type { ChildCompileContext, TreeExecutionHost } from '../_shared';
import { createTreePositionContext } from '../_shared';
import type { SubtreeCompileFrame } from '../subtree';

/** 发布已完成的坐标，不重新计算 */
export const assembleCoordinate = (
  runtime: CompileRuntime,
  ir: IRCoordinate,
  index: number,
  frame: SubtreeCompileFrame,
  compiled: CompiledCoordinate,
): void => {
  const {
    context: { transformChains, pathPrefix, layout },
    state: { geometries, publications, allocations },
  } = frame;
  if (frame.context.paintOnly) {
    if (frame.context.collectPaintGeometry) geometries.push(compiled);
    return;
  }
  const coordinateIrPath = buildCompileChildPath(pathPrefix, index);
  const localCenter = compiled.position;

  const globalCenter =
    transformChains.length === 0
      ? localCenter
      : runtime.state.execution.scopeTransformComposer.apply(localCenter, transformChains);
  const coordinateLayout = { position: globalCenter };
  runtime.state.execution.namespaceStack.register(
    ir.id,
    {
      geometry: coordinateLayout,
      irPath: [...coordinateIrPath, 'id'],
    },
    runtime.state.execution.warningOccurrence,
  );
  publications.push(coordinateLayout);
  if (layout?.shouldSkipAllocation !== true) {
    allocations.push({ boundsPoints: [localCenter], shouldSkipAllocation: layout?.shouldSkipAllocation });
  }
  if (!frame.context.skipGeometries) geometries.push(compiled);
};

/** 全量与增量共用的 Coordinate 确定化逻辑 */
export const resolveCoordinateInput = (
  ir: IRCoordinate,
  coordinateIrPath: PropertyPath,
  inheritance: CanonicalScopeInheritance,
): CanonicalCoordinate =>
  Array.isArray(ir.position)
    ? { id: ir.id, position: ir.position }
    : 'direction' in ir.position
      ? resolveCoordinate(ir, {
          positionDistance:
            ir.position.distance === undefined
              ? resolveDefaultPositionDistance(inheritance.defaults, inheritance.theme, [
                  ...coordinateIrPath,
                  'position',
                ])
              : undefined,
          theme: inheritance.theme,
          fieldPath: [...coordinateIrPath, 'position'],
        })
      : resolveCoordinate(ir);

/** 编译坐标并直接发布位置，供后续命名引用与 Scope 包络使用 */
export const visitCoordinate = (
  { runtime, output }: TreeExecutionHost,
  ir: IRCoordinate,
  frame: SubtreeCompileFrame,
  site: Pick<ChildCompileContext, 'index' | 'occurrence'>,
): void => {
  const { index, occurrence } = site;
  // 生成坐标可复用编译结果，但仍须在当前作用域注册名称并汇总几何
  if (frame.context.paintOnly && !frame.context.collectPaintGeometry) return;
  const coordinateIrPath = buildCompileChildPath(frame.context.pathPrefix, index);
  const compiled = output.compositeDispatcher
    ? output.compositeDispatcher.coordinate(runtime, occurrence, ir, coordinateIrPath, frame.context)
    : compileCoordinate(
        resolveCoordinateInput(ir, coordinateIrPath, frame.context.inheritance),
        createTreePositionContext(runtime, frame.context.transformChains, undefined, frame.context.inheritance),
      );
  assembleCoordinate(runtime, ir, index, frame, compiled);
};
