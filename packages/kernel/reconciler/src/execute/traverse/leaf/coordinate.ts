import { resolveCoordinate, resolveDefaultPositionDistance, compileCoordinate } from '@retikz/core';
import type { IRCoordinate, CompiledCoordinate } from '@retikz/core';

import type { CompileRuntime } from '../../runtime';
import { createCompileChildPath } from '../../shared';
import type { ChildCompileContext, TreeExecutionHost } from '../_shared';
import { createTreePositionContext } from '../_shared';
import type { SubtreeCompileRuntime } from '../subtree';

/** 发布已完成的坐标，不重新计算 */
export const assembleCoordinate = (
  runtime: CompileRuntime,
  ir: IRCoordinate,
  index: number,
  frame: SubtreeCompileRuntime,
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
  const coordinateIrPath = createCompileChildPath(pathPrefix, index);
  const localCenter = compiled.position;

  const globalCenter =
    transformChains.length === 0
      ? localCenter
      : runtime.state.execution.scopeTransformComposer.apply(localCenter, transformChains);
  const coordinateLayout = { position: globalCenter };
  runtime.state.execution.namespaceStack.register(ir.id, {
    geometry: coordinateLayout,
    irPath: [...coordinateIrPath, 'id'],
  });
  publications.push(coordinateLayout);
  if (layout?.shouldSkipAllocation !== true) {
    allocations.push({ boundsPoints: [localCenter], shouldSkipAllocation: layout?.shouldSkipAllocation });
  }
  if (!frame.context.skipGeometries) geometries.push(compiled);
};

/** 编译坐标并直接发布位置，供后续命名引用与 Scope 包络使用 */
export const visitCoordinate = (
  { runtime, output }: TreeExecutionHost,
  ir: IRCoordinate,
  frame: SubtreeCompileRuntime,
  site: Pick<ChildCompileContext, 'index' | 'occurrence'>,
): void => {
  const { index, occurrence } = site;
  // 生成坐标可复用编译结果，但仍须在当前作用域注册名称并汇总几何
  if (frame.context.paintOnly && !frame.context.collectPaintGeometry) return;
  const coordinateIrPath = createCompileChildPath(frame.context.pathPrefix, index);
  const compiled = output.compositeDispatcher
    ? output.compositeDispatcher.coordinate(runtime, occurrence, ir, coordinateIrPath, frame.context)
    : compileCoordinate(
        Array.isArray(ir.position)
          ? { id: ir.id, position: ir.position }
          : 'direction' in ir.position
            ? resolveCoordinate(ir, {
                nodeDistance:
                  ir.position.distance === undefined
                    ? resolveDefaultPositionDistance(
                        frame.context.inheritance.defaults,
                        frame.context.inheritance.theme,
                        [...coordinateIrPath, 'position'],
                      )
                    : undefined,
                theme: frame.context.inheritance.theme,
                fieldPath: [...coordinateIrPath, 'position'],
              })
            : resolveCoordinate(ir),
        createTreePositionContext(runtime, frame.context.transformChains, undefined, frame.context.inheritance),
      );
  assembleCoordinate(runtime, ir, index, frame, compiled);
};
