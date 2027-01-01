import type { CanonicalPathStep } from '../../../resolve';
import type { IRPosition } from '../../../schemas';
import { FoldStepVia } from '../../../schemas';
import {
  DEFAULT_BEND_IN_ANGLE,
  DEFAULT_BEND_LOOSENESS,
  DEFAULT_BEND_OUT_ANGLE,
  bendControlPoints,
  outInControlPoints,
} from '../../../shared/geometry';
import { isAutoBoundaryTarget } from '../target';
import type { PathCommandEmitter } from './commands';
import type { PathLoweringContext, PathPreviousTarget } from './cursor';
import { clipTarget, isPointWithinTolerance } from './utils';

/** 连接前驱目标与当前目标的普通 path segment step */
type PathSegmentStep = Extract<CanonicalPathStep, { kind: 'line' | 'axis-line' | 'curve' | 'cubic' | 'bend' | 'fold' }>;

/** 单个 segment step 降级所需的步骤前置输入 */
type InputSegmentStepLowering = Readonly<{
  /** 最近一个有效目标 step；首步自包含图形接续时可为空并由 `penOverride` 提供起点 */
  previous: PathPreviousTarget | null;
  /** 当前 step 预解析后的目标 anchor */
  currentAnchor: IRPosition;
  /** 特殊形状留下且将由当前 segment 消费的笔位覆盖 */
  penOverride: IRPosition | null;
}>;

const PATH_SEGMENT_STEP_KINDS: ReadonlySet<string> = new Set(['line', 'axis-line', 'curve', 'cubic', 'bend', 'fold']);

/** 根据 fold step 的方向计算正交折角点 */
const foldCornersOf = (
  previous: IRPosition,
  current: IRPosition,
  via: FoldStepVia,
  fraction = 0.5,
): Array<IRPosition> => {
  if (via === FoldStepVia.HorizontalThenVertical) return [[current[0], previous[1]]];
  if (via === FoldStepVia.VerticalThenHorizontal) return [[previous[0], current[1]]];
  if (via === FoldStepVia.HorizontalVerticalHorizontal) {
    const x = previous[0] + (current[0] - previous[0]) * fraction;
    return [
      [x, previous[1]],
      [x, current[1]],
    ];
  }

  const y = previous[1] + (current[1] - previous[1]) * fraction;
  return [
    [previous[0], y],
    [current[0], y],
  ];
};

/** 判断 step 是否属于普通 segment family */
export const isPathSegmentStep = (canon: CanonicalPathStep): canon is PathSegmentStep =>
  PATH_SEGMENT_STEP_KINDS.has(canon.kind);

/** 将普通 segment step 降级为路径命令，返回 `false` 表示 target clipping 失败且调用方应跳过整个路径 */
export const lowerSegmentStep = (
  step: PathSegmentStep,
  input: InputSegmentStepLowering,
  context: Pick<PathLoweringContext, 'targetView' | 'scopeChain'>,
  commandEmitter: PathCommandEmitter,
): boolean => {
  const { previous, currentAnchor, penOverride } = input;
  const { targetView, scopeChain } = context;
  const fromReference = penOverride ?? previous?.anchor;
  if (fromReference === undefined) return false;

  const sourceAuto = penOverride === null && previous !== null && isAutoBoundaryTarget(previous.step.to);
  const clipFrom = (toward: IRPosition): IRPosition | null =>
    penOverride ?? (previous === null ? null : clipTarget(previous.step.to, toward, context));

  if (step.kind === 'line') {
    const fromClip = clipFrom(currentAnchor);
    const toClip = clipTarget(step.to, fromReference, context);
    if (!fromClip || !toClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitLine(toClip, isAutoBoundaryTarget(step.to));

    return true;
  }

  if (step.kind === 'axis-line') {
    const fromClip = clipFrom(currentAnchor);
    if (!fromClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitLine(currentAnchor);

    return true;
  }

  if (step.kind === 'curve') {
    const fromClip = clipFrom(step.control);
    const toClip = clipTarget(step.to, step.control, context);
    if (!fromClip || !toClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitQuad(step.control, toClip, isAutoBoundaryTarget(step.to));

    return true;
  }

  if (step.kind === 'cubic') {
    const fromClip = clipFrom(step.control1);
    const toClip = clipTarget(step.to, step.control2, context);
    if (!fromClip || !toClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitCubic({
      control1: step.control1,
      control2: step.control2,
      to: toClip,
      sourceAutoBoundary: isAutoBoundaryTarget(step.to),
    });

    return true;
  }

  if (step.kind === 'bend') {
    const [control1, control2] =
      'outAngle' in step || 'inAngle' in step
        ? outInControlPoints(
            fromReference,
            currentAnchor,
            ('outAngle' in step ? step.outAngle : undefined) ?? DEFAULT_BEND_OUT_ANGLE,
            ('inAngle' in step ? step.inAngle : undefined) ?? DEFAULT_BEND_IN_ANGLE,
            step.looseness ?? DEFAULT_BEND_LOOSENESS,
          )
        : bendControlPoints(fromReference, currentAnchor, step.bendDirection, step.bendAngle);
    const fromClip = clipFrom(control1);
    const toClip = clipTarget(step.to, control2, context);
    if (!fromClip || !toClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitCubic({
      control1,
      control2,
      to: toClip,
      sourceAutoBoundary: isAutoBoundaryTarget(step.to),
    });

    return true;
  }

  const corners =
    step.via === '-|-' || step.via === '|-|'
      ? foldCornersOf(fromReference, currentAnchor, step.via, step.fraction)
      : foldCornersOf(fromReference, currentAnchor, step.via);
  let points = [fromReference, ...corners, currentAnchor];
  const sourceAutoBoundary = sourceAuto;
  const targetAutoBoundary = isAutoBoundaryTarget(step.to);

  if (sourceAutoBoundary) points = targetView.clipPolylineTarget(previous.step.to, points, scopeChain);
  if (targetAutoBoundary) points = targetView.clipPolylineTarget(step.to, points.toReversed(), scopeChain).reverse();
  const lastPoint = points.at(-1);
  if (lastPoint === undefined) return true;

  const fromToward = points.find(candidate => !isPointWithinTolerance(candidate, points[0])) ?? currentAnchor;
  const toToward = points.findLast(candidate => !isPointWithinTolerance(candidate, lastPoint)) ?? fromReference;
  const fromClip = sourceAutoBoundary ? points[0] : clipFrom(fromToward);
  const toClip = targetAutoBoundary ? lastPoint : clipTarget(step.to, toToward, context);
  if (!fromClip || !toClip) return false;

  points = [fromClip, ...points.slice(1, -1), toClip].filter(
    (position, index, all) => index === 0 || !isPointWithinTolerance(position, all[index - 1]),
  );
  if (points.length < 2) return true;

  commandEmitter.startSegment(points[0], sourceAutoBoundary);
  for (let index = 1; index < points.length; index += 1) {
    commandEmitter.emitLine(points[index], index === points.length - 1 && targetAutoBoundary);
  }

  return true;
};
