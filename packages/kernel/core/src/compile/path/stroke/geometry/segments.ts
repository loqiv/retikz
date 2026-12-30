import type { CanonicalPathStep } from '../../../../resolve';
import type { IRPosition } from '../../../../schemas';
import {
  DEFAULT_BEND_IN_ANGLE,
  DEFAULT_BEND_LOOSENESS,
  DEFAULT_BEND_OUT_ANGLE,
  bendControlPoints,
  outInControlPoints,
} from '../../../../shared/geometry';
import { clipTarget, foldCornersOf, isAutoBoundaryTarget, isPointWithinTolerance } from '../../target';
import type { StrokeLoweringContext } from '../types';
import type { PathCommandEmitter } from './commands';
import type { StrokePreviousTarget } from './cursor';

/** 连接前驱目标与当前目标的普通 path segment step */
type StrokeSegmentStep = Extract<
  CanonicalPathStep,
  { kind: 'line' | 'axis-line' | 'curve' | 'cubic' | 'bend' | 'fold' }
>;

/** 单个 segment step 降级所需的步骤前置输入 */
type InputSegmentStepLowering = Readonly<{
  /** 最近一个有效目标 step；首步自包含图形接续时可为空并由 `penOverride` 提供起点 */
  previous: StrokePreviousTarget | null;
  /** 当前 step 预解析后的目标 anchor */
  currentAnchor: IRPosition;
  /** 特殊形状留下且将由当前 segment 消费的笔位覆盖 */
  penOverride: IRPosition | null;
}>;

const STROKE_SEGMENT_STEP_KINDS: ReadonlySet<string> = new Set(['line', 'axis-line', 'curve', 'cubic', 'bend', 'fold']);

/** 判断 step 是否属于普通 segment family */
export const isStrokeSegmentStep = (canon: CanonicalPathStep): canon is StrokeSegmentStep =>
  STROKE_SEGMENT_STEP_KINDS.has(canon.kind);

/** 将普通 segment step 降级为路径命令，返回 `false` 表示 target clipping 失败且调用方应跳过整个路径 */
export const lowerSegmentStep = (
  step: StrokeSegmentStep,
  input: InputSegmentStepLowering,
  context: Pick<StrokeLoweringContext, 'targetView' | 'scopeChain'>,
  commandEmitter: PathCommandEmitter,
): boolean => {
  const { previous, currentAnchor, penOverride } = input;
  const { targetView, scopeChain } = context;

  const sourceAuto = penOverride === null && previous !== null && isAutoBoundaryTarget(previous.step.to);

  if (step.kind === 'line') {
    const fromClip = penOverride ?? clipTarget(previous!.step.to, currentAnchor, context);
    const toClip = clipTarget(step.to, penOverride ?? previous!.anchor, context);
    if (!fromClip || !toClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitLine(toClip, isAutoBoundaryTarget(step.to));

    return true;
  }

  if (step.kind === 'axis-line') {
    const fromClip = penOverride ?? clipTarget(previous!.step.to, currentAnchor, context);
    if (!fromClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitLine(currentAnchor);

    return true;
  }

  if (step.kind === 'curve') {
    const fromClip = penOverride ?? clipTarget(previous!.step.to, step.control, context);
    const toClip = clipTarget(step.to, step.control, context);
    if (!fromClip || !toClip) return false;

    commandEmitter.startSegment(fromClip, sourceAuto);
    commandEmitter.emitQuad(step.control, toClip, isAutoBoundaryTarget(step.to));

    return true;
  }

  if (step.kind === 'cubic') {
    const fromClip = penOverride ?? clipTarget(previous!.step.to, step.control1, context);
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
    const fromReference = penOverride ?? previous!.anchor;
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
    const fromClip = penOverride ?? clipTarget(previous!.step.to, control1, context);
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

  const fromReference = penOverride ?? previous!.anchor;
  const corners =
    step.via === '-|-' || step.via === '|-|'
      ? foldCornersOf(fromReference, currentAnchor, step.via, step.fraction)
      : foldCornersOf(fromReference, currentAnchor, step.via);
  let points = [fromReference, ...corners, currentAnchor];
  const sourceAutoBoundary = sourceAuto;
  const targetAutoBoundary = isAutoBoundaryTarget(step.to);

  if (sourceAutoBoundary) points = targetView.clipPolylineTarget(previous.step.to, points, scopeChain);
  if (targetAutoBoundary) points = targetView.clipPolylineTarget(step.to, points.toReversed(), scopeChain).reverse();
  if (points.length === 0) return true;

  const fromToward = points.find(candidate => !isPointWithinTolerance(candidate, points[0])) ?? currentAnchor;
  const toToward = points.findLast(candidate => !isPointWithinTolerance(candidate, points.at(-1)!)) ?? fromReference;
  const fromClip = sourceAutoBoundary ? points[0] : (penOverride ?? clipTarget(previous!.step.to, fromToward, context));
  const toClip = targetAutoBoundary ? points.at(-1)! : clipTarget(step.to, toToward, context);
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
