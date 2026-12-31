import type { PathCommand } from '@retikz/core';
import type { Position, StepCurveInterpolation } from '@retikz/math';
import { curve as mathCurve } from '@retikz/math';

import { pointsToLineCommands } from '../../../geometry';
import { PathCurve } from '../../../schemas';
import type { CompiledPathCurve } from './types';

/** 在二维点列（映射角色空间或屏幕空间）中展开三种正交阶梯转折顶点 */
export const expandStepVertices2D = (
  vertices: ReadonlyArray<ReadonlyArray<number>>,
  curve: StepCurveInterpolation,
  closed: boolean,
): Array<Position> =>
  mathCurve.expandStepPoints(
    vertices.map((vertex): Position => [vertex[0], vertex[1]]),
    curve,
    closed,
  );

/** 按指定曲线连接方式将屏幕坐标点序列编译为纯领域 `CompiledPathCurve`；顶点数不足构成有效曲线时返回 `null` */
export const pointsToCompiledPathCurve = (
  points: ReadonlyArray<Position>,
  closed: boolean,
  curve: PathCurve = PathCurve.Linear,
): CompiledPathCurve | null => {
  if (curve === PathCurve.Linear) {
    const commands = pointsToLineCommands(points, closed);
    return commands === null ? null : { kind: 'commands', commands };
  }
  if (curve === PathCurve.Step || curve === PathCurve.StepBefore || curve === PathCurve.StepAfter) {
    if (points.length < 2) return null;
    const commands = pointsToLineCommands(expandStepVertices2D(points, curve, closed), closed);
    return commands === null ? null : { kind: 'commands', commands };
  }

  if (points.length < 2) return null;
  if (curve === PathCurve.CatmullRom) {
    const pathPoints: Array<Position> = closed ? [...points, points[0]] : [...points];
    return {
      kind: 'smooth',
      start: [pathPoints[0][0], pathPoints[0][1]],
      points: pathPoints.slice(1).map((pt): Position => [pt[0], pt[1]]),
      tension: 1,
      closed,
    };
  }

  const segments = mathCurve.interpolate(points, curve, { closed });
  if (segments.length === 0) return null;

  const commands: Array<PathCommand> = [{ kind: 'move', to: [points[0][0], points[0][1]] }, ...segments];
  if (closed) commands.push({ kind: 'close' });
  return { kind: 'commands', commands };
};
