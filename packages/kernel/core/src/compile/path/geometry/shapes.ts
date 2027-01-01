import {
  collectArcBoundingCandidates,
  collectEllipseArcBoundingCandidates,
  curve,
  pointAtArcAngle,
  pointAtEllipseArcAngle,
  rectOutline,
} from '@retikz/math';

import type { CanonicalPathStep } from '../../../resolve';
import type { IRPosition } from '../../../schemas';
import { BuiltinCompileWarningCode } from '../../_shared';
import { isAutoBoundaryTarget } from '../target';
import type { PathLoweringContext, PathLoweringState } from './cursor';
import { clipTarget, isPointWithinTolerance, nodeIdFromResolvableTarget, PATH_SHAPE_STEP_KINDS } from './utils';

/** 由几何形状产生路径命令的 shape step */
type PathShapeStep = Extract<
  CanonicalPathStep,
  { kind: 'cycle' | 'rectangle' | 'arc' | 'circlePath' | 'ellipsePath' | 'smooth' }
>;

type RectangleShapeStep = Extract<PathShapeStep, { kind: 'rectangle' }>;
type ArcShapeStep = Extract<PathShapeStep, { kind: 'arc' }>;
type CircleOrEllipseShapeStep = Extract<PathShapeStep, { kind: 'circlePath' | 'ellipsePath' }>;
type SmoothShapeStep = Extract<PathShapeStep, { kind: 'smooth' }>;

/** 判断 step 是否属于 shape family */
export const isPathShapeStep = (canon: CanonicalPathStep): canon is PathShapeStep =>
  PATH_SHAPE_STEP_KINDS.has(canon.kind);

/** 降级闭合子路径步骤 */
const lowerCycleStep = (context: PathLoweringContext, state: PathLoweringState): boolean => {
  const { targetView, scopeChain } = context;
  const { commandEmitter, cursor } = state;
  const usedOverride = cursor.takePenOverride();
  const moveTo = cursor.lastMoveTarget();
  const previous = cursor.previous();
  if (!moveTo || (!previous && !usedOverride)) return true;

  const moveAnchor = targetView.pointOfTarget(moveTo, scopeChain);
  if (!moveAnchor) return false;

  const fromClip = usedOverride ?? (previous ? clipTarget(previous.step.to, moveAnchor, context) : null);
  const toClip = clipTarget(moveTo, fromClip ?? previous?.anchor ?? moveAnchor, context);
  if (!fromClip || !toClip) return false;

  if (commandEmitter.hasPendingSubPath()) {
    commandEmitter.startSegment(
      fromClip,
      usedOverride === null && previous !== null && isAutoBoundaryTarget(previous.step.to),
    );
    if (isPointWithinTolerance(fromClip, toClip)) commandEmitter.emitClose();
    else commandEmitter.emitLine(toClip, isAutoBoundaryTarget(moveTo));
    cursor.setPenOverride(commandEmitter.getLastEnd());
    return true;
  }

  if (
    isPointWithinTolerance(fromClip, commandEmitter.getLastEnd()) &&
    isPointWithinTolerance(toClip, commandEmitter.getSubPathStart())
  ) {
    commandEmitter.emitClose();
    cursor.setPenOverride(commandEmitter.getLastEnd());
    return true;
  }

  commandEmitter.startSegment(
    fromClip,
    usedOverride === null && previous !== null && isAutoBoundaryTarget(previous.step.to),
  );
  commandEmitter.emitLine(toClip, isAutoBoundaryTarget(moveTo));
  cursor.setPenOverride(commandEmitter.getLastEnd());
  return true;
};

/** 降级轴对齐矩形步骤 */
const lowerRectangleStep = (
  step: RectangleShapeStep,
  index: number,
  context: PathLoweringContext,
  state: PathLoweringState,
): boolean => {
  const { targetView, scopeChain, warn } = context;
  const { commandEmitter, cursor } = state;
  const from = targetView.pointOfTarget(step.from, scopeChain);
  const to = targetView.pointOfTarget(step.to, scopeChain);
  if (!from || !to) {
    const fromId = nodeIdFromResolvableTarget(step.from);
    const toId = nodeIdFromResolvableTarget(step.to);
    if (!from && fromId !== undefined) {
      warn(
        BuiltinCompileWarningCode.UnresolvedNodeReference,
        `Rectangle from references undefined node id '${fromId}'; the entire path is skipped`,
        ['children', index, 'from'],
      );
    }

    if (!to && toId !== undefined) {
      warn(
        BuiltinCompileWarningCode.UnresolvedNodeReference,
        `Rectangle to references undefined node id '${toId}'; the entire path is skipped`,
        ['children', index, 'to'],
      );
    }

    return false;
  }

  let rectangleStart: IRPosition | null = null;
  for (const operation of rectOutline(from, to, step.cornerRadius)) {
    switch (operation.kind) {
      case 'move': {
        commandEmitter.emitMove(operation.to);
        rectangleStart = operation.to;
        break;
      }
      case 'line': {
        commandEmitter.emitLine(operation.to);
        break;
      }
      case 'arc': {
        commandEmitter.emitArc({
          center: operation.center,
          radius: operation.radius,
          startAngle: operation.startAngleDeg,
          endAngle: operation.endAngleDeg,
        });
        break;
      }
      case 'close': {
        commandEmitter.emitClose();
        break;
      }
    }
  }

  const minX = Math.min(from[0], to[0]);
  const maxX = Math.max(from[0], to[0]);
  const minY = Math.min(from[1], to[1]);
  const maxY = Math.max(from[1], to[1]);
  commandEmitter.boundsPoints.push([minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]);
  if (rectangleStart) cursor.setPenOverride(rectangleStart);
  return true;
};

/** 降级圆弧或椭圆弧步骤 */
const lowerArcStep = (
  step: ArcShapeStep,
  index: number,
  context: PathLoweringContext,
  state: PathLoweringState,
): boolean => {
  const { targetView, scopeChain, warn } = context;
  const { commandEmitter, cursor } = state;
  let center: IRPosition;
  if (step.center !== undefined) {
    const resolved = targetView.pointOfTarget(step.center, scopeChain);
    if (!resolved) {
      const centerId = nodeIdFromResolvableTarget(step.center);
      if (centerId !== undefined) {
        warn(
          BuiltinCompileWarningCode.UnresolvedNodeReference,
          `Arc step center references undefined node id '${centerId}'; the entire path is skipped`,
          ['children', index, 'center'],
        );
      }

      return false;
    }

    center = resolved;
  } else {
    const cursorOrigin = cursor.getPenOverride() ?? cursor.previous()?.anchor;
    if (!cursorOrigin) {
      warn(
        BuiltinCompileWarningCode.PathTooShort,
        `Step '${step.kind}' requires a previous position; the entire path is skipped`,
        ['children', index],
      );
      return false;
    }
    center = cursorOrigin;
  }

  if (typeof step.radius === 'object') {
    const radiusX = step.radius.x;
    const radiusY = step.radius.y;
    commandEmitter.startSegment(pointAtEllipseArcAngle({ center, radiusX, radiusY, angleDeg: step.startAngle }));
    commandEmitter.emitEllipseArc({
      center,
      radiusX,
      radiusY,
      startAngle: step.startAngle,
      endAngle: step.endAngle,
    });
    commandEmitter.boundsPoints.push(
      ...collectEllipseArcBoundingCandidates({
        center,
        radiusX,
        radiusY,
        startAngleDeg: step.startAngle,
        endAngleDeg: step.endAngle,
      }),
    );
    cursor.setPenOverride(pointAtEllipseArcAngle({ center, radiusX, radiusY, angleDeg: step.endAngle }));
    return true;
  }

  const radius = step.radius;
  commandEmitter.startSegment(pointAtArcAngle(center, radius, step.startAngle));
  commandEmitter.emitArc({ center, radius, startAngle: step.startAngle, endAngle: step.endAngle });
  commandEmitter.boundsPoints.push(
    ...collectArcBoundingCandidates({
      center,
      radius,
      startAngleDeg: step.startAngle,
      endAngleDeg: step.endAngle,
    }),
  );
  cursor.setPenOverride(pointAtArcAngle(center, radius, step.endAngle));
  return true;
};

/** 降级整圆、椭圆及其局部弧步骤 */
const lowerCircleOrEllipseStep = (
  step: CircleOrEllipseShapeStep,
  index: number,
  context: PathLoweringContext,
  state: PathLoweringState,
): boolean => {
  const { commandEmitter, cursor } = state;
  const center = cursor.getPenOverride() ?? cursor.previous()?.anchor;
  if (!center) {
    context.warn(
      BuiltinCompileWarningCode.PathTooShort,
      `Step '${step.kind}' requires a previous position; the entire path is skipped`,
      ['children', index],
    );
    return false;
  }
  const radiusX = step.kind === 'circlePath' ? step.radius : step.radius.x;
  const radiusY = step.kind === 'circlePath' ? step.radius : step.radius.y;
  if ('startAngle' in step) {
    const { startAngle, endAngle } = step;
    commandEmitter.startSegment(pointAtEllipseArcAngle({ center, radiusX, radiusY, angleDeg: startAngle }));
    commandEmitter.emitEllipseArc({ center, radiusX, radiusY, startAngle, endAngle });
    commandEmitter.boundsPoints.push(
      ...collectEllipseArcBoundingCandidates({
        center,
        radiusX,
        radiusY,
        startAngleDeg: startAngle,
        endAngleDeg: endAngle,
      }),
    );
    switch (step.closed) {
      case 'chord': {
        commandEmitter.emitClose();
        cursor.setPenOverride(pointAtEllipseArcAngle({ center, radiusX, radiusY, angleDeg: startAngle }));
        break;
      }
      case 'sector': {
        commandEmitter.emitLine(center);
        commandEmitter.emitClose();
        cursor.setPenOverride(center);
        break;
      }
      default: {
        cursor.setPenOverride(pointAtEllipseArcAngle({ center, radiusX, radiusY, angleDeg: endAngle }));
        break;
      }
    }

    return true;
  }

  commandEmitter.startSegment([center[0] + radiusX, center[1]]);
  commandEmitter.emitEllipseArc({ center, radiusX, radiusY, startAngle: 0, endAngle: 360 });
  commandEmitter.boundsPoints.push(
    [center[0] + radiusX, center[1]],
    [center[0] - radiusX, center[1]],
    [center[0], center[1] + radiusY],
    [center[0], center[1] - radiusY],
  );
  cursor.setPenOverride(center);
  return true;
};

/** 降级平滑曲线步骤 */
const lowerSmoothStep = (
  step: SmoothShapeStep,
  index: number,
  context: PathLoweringContext,
  state: PathLoweringState,
): boolean => {
  const { targetView, scopeChain, warn } = context;
  const { commandEmitter, cursor } = state;
  const previous = cursor.previous();
  const usedOverride = cursor.getPenOverride();
  if (usedOverride === null && previous === null) {
    warn(
      BuiltinCompileWarningCode.PathTooShort,
      `Step '${step.kind}' requires a previous position; the entire path is skipped`,
      ['children', index],
    );
    return false;
  }
  const resolvedPoints: Array<IRPosition> = [];

  for (let pointIndex = 0; pointIndex < step.points.length; pointIndex++) {
    const point = step.points[pointIndex];
    const resolved = targetView.pointOfTarget(point, scopeChain);
    if (!resolved) {
      const pointId = nodeIdFromResolvableTarget(point);
      if (pointId !== undefined) {
        warn(
          BuiltinCompileWarningCode.UnresolvedNodeReference,
          `Smooth step point references undefined node id '${pointId}'; the entire path is skipped`,
          ['children', index, 'points', pointIndex],
        );
      }

      return false;
    }

    resolvedPoints.push(resolved);
  }

  const fromClip =
    usedOverride ?? (previous === null ? null : clipTarget(previous.step.to, resolvedPoints[0], context));
  if (!fromClip) return false;

  const segments = curve.catmullRomToCubic([fromClip, ...resolvedPoints], step.tension);
  const finalIndex = segments.length - 1;
  const finalSegment = segments[finalIndex];
  const finalTarget = step.points[step.points.length - 1];
  if (isAutoBoundaryTarget(finalTarget)) {
    // 端点重复 knot 可使一阶导数为零，沿首个非零控制差向量确定极限入射方向
    const from = finalIndex === 0 ? fromClip : segments[finalIndex - 1].to;
    const toward =
      [finalSegment.control2, finalSegment.control1, from].find(
        point => !isPointWithinTolerance(point, finalSegment.to),
      ) ?? finalSegment.to;
    const distance = Math.hypot(toward[0] - finalSegment.to[0], toward[1] - finalSegment.to[1]);
    const boundaryToward: IRPosition =
      distance === 0
        ? toward
        : [
            finalSegment.to[0] + (toward[0] - finalSegment.to[0]) / distance,
            finalSegment.to[1] + (toward[1] - finalSegment.to[1]) / distance,
          ];
    const to = clipTarget(finalTarget, boundaryToward, context);
    if (!to) return false;

    // 自动连接只平移终端控制臂，保持入射方向，避免端点裁剪后箭头反向
    const control2: IRPosition = [
      to[0] + finalSegment.control2[0] - finalSegment.to[0],
      to[1] + finalSegment.control2[1] - finalSegment.to[1],
    ];
    segments[finalIndex] = { ...finalSegment, control2, to };
  }

  commandEmitter.startSegment(
    fromClip,
    usedOverride === null && previous !== null && isAutoBoundaryTarget(previous.step.to),
  );

  for (const [segmentIndex, segment] of segments.entries()) {
    commandEmitter.emitCubic({
      control1: segment.control1,
      control2: segment.control2,
      to: segment.to,
      sourceAutoBoundary: segmentIndex === finalIndex && isAutoBoundaryTarget(finalTarget),
    });
  }

  cursor.setPenOverride(commandEmitter.getLastEnd());
  return true;
};

/** 将 shape family step 降级为路径命令，返回 `false` 表示 target clipping 或 provider 解析失败且应跳过整个路径 */
export const lowerShapeStep = (
  step: PathShapeStep,
  index: number,
  context: PathLoweringContext,
  state: PathLoweringState,
): boolean => {
  switch (step.kind) {
    case 'cycle':
      return lowerCycleStep(context, state);
    case 'rectangle':
      return lowerRectangleStep(step, index, context, state);
    case 'arc':
      return lowerArcStep(step, index, context, state);
    case 'circlePath':
    case 'ellipsePath':
      return lowerCircleOrEllipseStep(step, index, context, state);
    case 'smooth':
      return lowerSmoothStep(step, index, context, state);
  }
};
