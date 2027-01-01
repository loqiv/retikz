import type { PropertyPath } from '@retikz/foundation';
import type { CurveSegmentSample } from '@retikz/math';
import { DEFAULT_EPSILON, RAD_TO_DEG } from '@retikz/math';

import type { TextMeasurer } from '../../../contract';
import type {
  CanonicalPathLabel,
  CanonicalPathLabelPlacement,
  CanonicalPathStep,
  PathResolution,
} from '../../../resolve';
import type { IRPosition } from '../../../schemas';
import type { CompileWarning } from '../../_shared';
import type { TexLowerer } from '../../text';
import { layoutTextBlock } from '../../text';
import type { PathPositionModel, PathLabelSample, PathInterruptionLabel } from '../geometry';
import { samplePathPosition } from '../geometry';
import type { PathLabelSlots, PreparedPathLabelLayout, PlacedPathLabel } from './types';

/** 按路径采样点定位文本块，保留精确旋转边界与绘制变换 */
export const placePathLabel = (
  canon: Pick<CanonicalPathLabelPlacement, 'side' | 'sloped' | 'distance' | 'keepUpright'>,
  sample: CurveSegmentSample,
  block: Readonly<{ width: number; height: number }>,
  context: Readonly<{ round?: (value: number) => number }> = {},
): PlacedPathLabel => {
  const round = context.round ?? ((value: number) => value);
  const side = canon.side;
  const sloped = canon.sloped === true;
  const sideOffset = canon.distance;

  const blockWidth = block.width;
  const blockHeight = block.height;
  const ax = sample.point[0];
  const ay = sample.point[1];
  let left: number;
  let top: number;
  switch (side) {
    case 'bottom':
      left = ax - blockWidth / 2;
      top = ay + sideOffset;
      break;
    case 'left':
      left = ax - sideOffset - blockWidth;
      top = ay - blockHeight / 2;
      break;
    case 'right':
      left = ax + sideOffset;
      top = ay - blockHeight / 2;
      break;
    case 'center':
      left = ax - blockWidth / 2;
      top = ay - blockHeight / 2;
      break;
    default:
      left = ax - blockWidth / 2;
      top = ay - sideOffset - blockHeight;
      break;
  }

  const right = left + blockWidth;
  const bottom = top + blockHeight;
  const corners: Array<IRPosition> = [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom],
  ];
  if (!sloped) return { left, top, boundsPoints: corners };
  const rawRad = Math.atan2(sample.tangent[1], sample.tangent[0]);
  const rawDeg = rawRad * RAD_TO_DEG;
  const flipDelta = canon.keepUpright
    ? rawDeg > 90 + DEFAULT_EPSILON
      ? -1
      : rawDeg < -90 - DEFAULT_EPSILON
        ? 1
        : 0
    : 0;
  const angleDeg = rawDeg + flipDelta * 180;
  const angleRad = rawRad + flipDelta * Math.PI;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return {
    left,
    top,
    transforms: [{ kind: 'rotate', degrees: round(angleDeg), cx: round(ax), cy: round(ay) }],
    boundsPoints: corners.map(([x, y]): IRPosition => [
      ax + (x - ax) * cos - (y - ay) * sin,
      ay + (x - ax) * sin + (y - ay) * cos,
    ]),
  };
};

/** 提取可承载步骤标签的步骤配置 */
const stepLabelOf = (step: CanonicalPathStep): CanonicalPathLabel | undefined =>
  'label' in step ? step.label : undefined;

/** 空步骤标签槽位共享哨兵，避免无标签步骤重复分配空对象 */
const EMPTY_LABEL_LAYOUT: PreparedPathLabelLayout = {};

/** 路径标签布局上下文 */
export type PathLabelLayoutContext = Readonly<{
  round: (value: number) => number;
  measureText: TextMeasurer;
  lowerTex?: TexLowerer;
  onWarn: (warning: CompileWarning) => void;
  interruptions?: Array<PathInterruptionLabel>;
  prepared?: PathLabelSlots<PreparedPathLabelLayout>;
}>;

/** 按当前声明计算标签测量与放置，几何记录不保存旧标签 */
export const layoutPathLabels = (
  resolution: PathResolution,
  positions: PathPositionModel | undefined,
  context: PathLabelLayoutContext,
): Required<PathLabelSlots<PreparedPathLabelLayout>> => {
  const { canonicalPath: path, irPath } = resolution;
  const { interruptions, prepared } = context;
  const layoutLabel = (
    label: CanonicalPathLabel,
    cached: PreparedPathLabelLayout | undefined,
    warningPath: PropertyPath,
    locate: () => { visual?: CurveSegmentSample; logical?: PathLabelSample },
  ): PreparedPathLabelLayout => {
    if (cached?.placement === null) return cached;
    let placement = cached?.placement;
    let measurement = cached?.measurement;
    if (placement === undefined) {
      const located = locate();
      if (located.visual === undefined) return { ...cached, placement: null };
      measurement ??= layoutTextBlock(label.text.lines, label.text, {
        measureText: context.measureText,
        lowerTex: context.lowerTex,
        font: label.text.font,
        warn: (code, message) => context.onWarn({ code, message, path: warningPath }),
      });
      placement = {
        ...placePathLabel(label, located.visual, measurement, context),
        logicalSample: located.logical,
      };
    } else {
      measurement ??= layoutTextBlock(label.text.lines, label.text, {
        measureText: context.measureText,
        lowerTex: context.lowerTex,
        font: label.text.font,
        warn: (code, message) => context.onWarn({ code, message, path: warningPath }),
      });
    }
    // ⚡按步骤、宿主顺序收集已经定位的断线标签，避免 body 再遍历全部步骤
    if (interruptions !== undefined && label.interrupt && placement.logicalSample !== undefined) {
      interruptions.push({
        sample: placement.logicalSample,
        visualBoundsPoints: placement.boundsPoints,
        gap: label.gap,
      });
    }
    return { measurement, placement };
  };

  let steps: Array<PreparedPathLabelLayout> | undefined;
  for (let index = 0; index < path.children.length; index += 1) {
    const label = stepLabelOf(path.children[index]);
    if (label === undefined) continue;
    if (steps === undefined) {
      steps = new Array<PreparedPathLabelLayout>(path.children.length).fill(EMPTY_LABEL_LAYOUT);
    }
    steps[index] = layoutLabel(label, prepared?.steps?.[index], [...irPath, 'children', index, 'label'], () =>
      positions === undefined
        ? {}
        : (samplePathPosition(positions, {
            position: label.position,
            mode: label.positionMode,
            geometry: label.positionGeometry,
            sourceStepIndex: index,
          }) ?? {}),
    );
  }

  return {
    steps: steps ?? [],
    host: (path.label ?? []).map((label, index) =>
      layoutLabel(
        label,
        prepared?.host?.[index],
        resolution.isHostLabelArray ? [...irPath, 'label', index] : [...irPath, 'label'],
        () =>
          positions === undefined
            ? {}
            : (samplePathPosition(positions, {
                position: label.position,
                mode: label.positionMode,
                geometry: label.positionGeometry,
              }) ?? {}),
      ),
    ),
  };
};

/** 保持普通步骤、断线步骤、宿主标签的绘制顺序，源槽位仍按声明编号 */
export const visitPathLabels = <TLabel>(
  resolution: PathResolution,
  slots: PathLabelSlots<TLabel>,
  visit: (label: CanonicalPathLabel, slot: TLabel | undefined, kind: 'steps' | 'host', index: number) => void,
): void => {
  // ⚡只扫描一次步骤，延迟派发断线标签，保持原槽位与绘制顺序
  const children = resolution.canonicalPath.children;
  let interrupted: Array<{ label: CanonicalPathLabel; index: number }> | undefined;
  for (let index = 0; index < children.length; index++) {
    const label = stepLabelOf(children[index]);
    if (label === undefined) continue;
    if (label.interrupt) (interrupted ??= []).push({ label, index });
    else visit(label, slots.steps?.[index], 'steps', index);
  }
  if (interrupted !== undefined)
    for (const { label, index } of interrupted) visit(label, slots.steps?.[index], 'steps', index);
  for (const [index, label] of (resolution.canonicalPath.label ?? []).entries())
    visit(label, slots.host?.[index], 'host', index);
};
