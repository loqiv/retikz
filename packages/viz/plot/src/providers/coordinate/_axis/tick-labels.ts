import type { IRTextBlock, NodeTextAlign, TextBlockMeasurer, TextBlockMetrics } from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';
import { DEG_TO_RAD } from '@retikz/math';

import type {
  AxisGeometry,
  AxisPointFrame,
  AxisTextLayout,
  AxisTickLabelPlacement,
  MappedRoleValue,
} from '../../../contract';
import type { RotatedBox } from '../../../geometry';
import {
  buildRotatedBox,
  calculateAxisTickLabelOrientationAngle,
  calculateRotatedFrameAxes,
  calculateRotatedNormalSpan,
  defaultNearAxisTextAlignOf,
  doRotatedBoxesOverlap,
  placeAxisTickLabelNearAxis,
  projectRotatedBoxAlongAxis,
  sampleUniformIndices,
  snapTrigZero,
} from '../../../geometry';
import type {
  IRPlotAxisGuide,
  IRPlotAxisTickLabelAvoidStrategy,
  IRPlotAxisTickLabelEllipsisStrategy,
  IRPlotAxisTickLabelHideStrategy,
  IRPlotAxisTickLabelRotateStrategy,
  IRPlotAxisTickLabelStaggerStrategy,
  IRPlotAxisTickLabelWrapStrategy,
  IRPlotAxisTickLabels,
  IRPlotGuideTextStyle,
} from '../../../schemas';
import { AxisTickLabelAvoidKind, AxisTickLabelHideStrategy, AxisTickLabelOverflow } from '../../../schemas';
import { buildGuideTextMeasurement } from '../../../shared';

/** 默认水平直线轴自动旋转候选角度（度） */
const DEFAULT_AUTO_ROTATE_ANGLES: readonly [number, ...Array<number>] = [0, -30, -45, -60, -90];

/** 槽宽拟合时文字阅读方向与相邻刻度弦近垂直（<= 15°）的跳过阈值 */
const NEAR_PERPENDICULAR_SLOT_SIN = Math.sin(15 * DEG_TO_RAD);

/** 退化轴端点与重合刻度判定的几何距离阈值 */
const DEGENERATE_SPAN_EPSILON = 1e-9;

/** 水平开放直线轴默认避让策略链 */
const DEFAULT_HORIZONTAL_STRAIGHT_AVOID: ReadonlyArray<IRPlotAxisTickLabelAvoidStrategy> = [
  { kind: AxisTickLabelAvoidKind.Rotate },
  { kind: AxisTickLabelAvoidKind.Hide },
];

/** 其余轴默认避让策略链 */
const DEFAULT_GENERIC_AVOID: ReadonlyArray<IRPlotAxisTickLabelAvoidStrategy> = [{ kind: AxisTickLabelAvoidKind.Hide }];

/** 避让与边界平移期间保留原刻度帧与原序号，供标题留白与交点标签保序使用 */
export type AxisTickLabelItem = AxisTextLayout & Readonly<{ frame: AxisPointFrame; tickIndex: number }>;

/** 进入刻度标签布局引擎前的单条刻度标签输入 */
export type AxisTickLabelInput = Readonly<{
  frame: AxisPointFrame;
  mapped: MappedRoleValue;
  tickIndex: number;
  text: IRTextBlock;
  size: TextBlockMetrics;
  /** 可选单刻度法向占用长度（形状刻度按实际局部法向投影传入，省略时沿用上下文 `tickLength`） */
  tickLength?: number;
}>;

/** 刻度标签布局引擎上下文 */
export type AxisTickLabelLayoutInput = Readonly<{
  guide: IRPlotAxisGuide;
  geometry: AxisGeometry;
  baseStyle: IRPlotGuideTextStyle;
  tickLength: number;
  tickLabelGap: number;
  fontSize: number;
  textMeasurer: TextBlockMeasurer;
}>;

type OpenStraightAxisSpan = Readonly<{
  origin: Position;
  unitAxis: Readonly<Vector2>;
  length: number;
}>;

type WorkingTickLabel = {
  readonly frame: AxisPointFrame;
  readonly mapped: MappedRoleValue;
  readonly tickIndex: number;
  readonly inputIndex: number;
  readonly text: IRTextBlock;
  readonly tickLength: number;
  size: TextBlockMetrics;
  styleOverride?: AxisTextLayout['style'];
  measureKey?: string;
  rotate: number;
  staggerOffset: number;
  position: Position;
  textAlign?: NodeTextAlign;
};

type OverlapCache = {
  boxes: Array<RotatedBox> | null;
  clearAtSeparation: number;
};

type TickLabelLayoutEnv = AxisTickLabelLayoutInput &
  Readonly<{
    config: IRPlotAxisTickLabels;
    straightSpan: OpenStraightAxisSpan | null;
    placeAt: (
      frame: AxisPointFrame,
      size: TextBlockMetrics,
      rotate: number,
      effectiveGap: number,
      itemTickLength: number,
    ) => AxisTickLabelPlacement;
  }>;

const axisTickLabelsConfigOf = (guide: IRPlotAxisGuide): IRPlotAxisTickLabels | undefined =>
  guide.tickLabels !== undefined && guide.tickLabels !== false ? guide.tickLabels : undefined;

const openStraightSpanOf = (geometry: AxisGeometry): OpenStraightAxisSpan | null => {
  if (geometry.straight !== true) return null;
  const [negative, positive] = geometry.endpoints;
  const dx = positive[0] - negative[0];
  const dy = positive[1] - negative[1];
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length <= DEGENERATE_SPAN_EPSILON) return null;
  return { origin: negative, unitAxis: [dx / length, dy / length], length };
};

const boxOf = (item: Pick<WorkingTickLabel, 'position' | 'size' | 'rotate'>): RotatedBox =>
  buildRotatedBox(item.position, item.size, item.rotate);

const invalidateOverlapCache = (cache: OverlapCache): void => {
  cache.boxes = null;
  cache.clearAtSeparation = -1;
};

const hasAnyRotatedBoxOverlap = (boxes: ReadonlyArray<RotatedBox>, separation: number): boolean => {
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i];
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (doRotatedBoxesOverlap(a, boxes[j], separation)) return true;
    }
  }
  return false;
};

const cachedBoxesOf = (items: ReadonlyArray<WorkingTickLabel>, cache: OverlapCache): Array<RotatedBox> => {
  if (cache.boxes === null) cache.boxes = items.map(boxOf);
  return cache.boxes;
};

const hasWorkingOverlap = (
  items: ReadonlyArray<WorkingTickLabel>,
  separation: number,
  cache: OverlapCache,
): boolean => {
  if (cache.clearAtSeparation >= separation) return false;
  const boxes = cachedBoxesOf(items, cache);
  const overlapping = hasAnyRotatedBoxOverlap(boxes, separation);
  if (!overlapping && separation > cache.clearAtSeparation) {
    cache.clearAtSeparation = separation;
  }
  return overlapping;
};

const applyRotateStrategy = (
  items: Array<WorkingTickLabel>,
  strategy: IRPlotAxisTickLabelRotateStrategy,
  env: TickLabelLayoutEnv,
  cache: OverlapCache,
): void => {
  if (env.config.rotate !== undefined || env.config.orientation !== undefined) return;
  if (!hasWorkingOverlap(items, 0, cache)) return;

  const angles = strategy.angles ?? DEFAULT_AUTO_ROTATE_ANGLES;
  const recoverWhenFailed = strategy.recoverWhenFailed ?? true;
  const sampledIndices =
    strategy.sampleSize === undefined || items.length <= strategy.sampleSize
      ? Array.from({ length: items.length }, (_unused, index) => index)
      : sampleUniformIndices(items.length, strategy.sampleSize, true);

  let chosenAngle: number | undefined;
  let chosenPlacements: Array<AxisTickLabelPlacement> | undefined;
  let chosenFullBoxes: Array<RotatedBox> | undefined;
  let lastPlacements: Array<AxisTickLabelPlacement> | undefined;
  for (const angle of angles) {
    const candidatePlacements = sampledIndices.map(index => {
      const item = items[index];
      return env.placeAt(item.frame, item.size, angle, env.tickLabelGap, item.tickLength);
    });
    const candidateBoxes = candidatePlacements.map((placed, slot) =>
      buildRotatedBox(placed.position, items[sampledIndices[slot]].size, angle),
    );
    lastPlacements = candidatePlacements;
    if (!hasAnyRotatedBoxOverlap(candidateBoxes, 0)) {
      chosenAngle = angle;
      chosenPlacements = candidatePlacements;
      if (sampledIndices.length === items.length) chosenFullBoxes = candidateBoxes;
      break;
    }
  }

  if (chosenAngle === undefined) {
    if (recoverWhenFailed) return;
    chosenAngle = angles[angles.length - 1];
    chosenPlacements = lastPlacements;
  }

  const reusedPlacements = new Map<number, AxisTickLabelPlacement>();
  if (chosenPlacements !== undefined) {
    for (let slot = 0; slot < sampledIndices.length; slot += 1) {
      reusedPlacements.set(sampledIndices[slot], chosenPlacements[slot]);
    }
  }

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const placed =
      reusedPlacements.get(index) ?? env.placeAt(item.frame, item.size, chosenAngle, env.tickLabelGap, item.tickLength);
    item.rotate = chosenAngle;
    item.staggerOffset = 0;
    item.position = placed.position;
    item.textAlign = placed.textAlign;
  }
  if (chosenFullBoxes !== undefined) {
    cache.boxes = chosenFullBoxes;
    cache.clearAtSeparation = 0;
  } else {
    invalidateOverlapCache(cache);
  }
};

const applyStaggerStrategy = (
  items: Array<WorkingTickLabel>,
  strategy: IRPlotAxisTickLabelStaggerStrategy,
  env: TickLabelLayoutEnv,
  cache: OverlapCache,
): void => {
  if (!hasWorkingOverlap(items, 0, cache)) return;

  const maxRows = Math.min(strategy.rows ?? 2, items.length);
  if (maxRows < 2) return;

  let bandHeight = 0;
  for (const item of items) {
    const span = calculateRotatedNormalSpan(item.size, item.rotate, item.frame.normal);
    if (span > bandHeight) bandHeight = span;
  }
  const laneStep = bandHeight + (strategy.gap ?? env.tickLabelGap);

  for (let rows = 2; rows <= maxRows; rows += 1) {
    const candidates = items.map((item, index) => {
      const offset = (index % rows) * laneStep;
      const placed = env.placeAt(item.frame, item.size, item.rotate, env.tickLabelGap + offset, item.tickLength);
      return { offset, placed };
    });
    const isLastAttempt = rows === maxRows;
    const candidateBoxes = isLastAttempt
      ? null
      : candidates.map((candidate, index) =>
          buildRotatedBox(candidate.placed.position, items[index].size, items[index].rotate),
        );
    if (isLastAttempt || (candidateBoxes !== null && !hasAnyRotatedBoxOverlap(candidateBoxes, 0))) {
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        const candidate = candidates[index];
        item.staggerOffset = candidate.offset;
        item.position = candidate.placed.position;
        item.textAlign = candidate.placed.textAlign;
      }
      if (candidateBoxes !== null) {
        cache.boxes = candidateBoxes;
        cache.clearAtSeparation = 0;
      } else {
        invalidateOverlapCache(cache);
      }
      return;
    }
  }
};

const calculateSpatialSlotWidth = (
  items: ReadonlyArray<WorkingTickLabel>,
  spatialOrder: ReadonlyArray<number>,
  rank: number,
  isClosed: boolean,
  separation: number,
): number => {
  const count = spatialOrder.length;
  const current = items[spatialOrder[rank]];
  const neighborIndices: Array<number> = [];
  if (isClosed) {
    if (count >= 2) {
      neighborIndices.push(spatialOrder[(rank - 1 + count) % count]);
      neighborIndices.push(spatialOrder[(rank + 1) % count]);
    }
  } else {
    if (rank > 0) neighborIndices.push(spatialOrder[rank - 1]);
    if (rank < count - 1) neighborIndices.push(spatialOrder[rank + 1]);
  }

  const { ex } = calculateRotatedFrameAxes(current.rotate);
  let slotWidth = Number.POSITIVE_INFINITY;

  for (const neighborIndex of neighborIndices) {
    const neighbor = items[neighborIndex];
    const dx = neighbor.frame.point[0] - current.frame.point[0];
    const dy = neighbor.frame.point[1] - current.frame.point[1];
    const distance = Math.hypot(dx, dy);
    if (distance <= DEGENERATE_SPAN_EPSILON) return 0;

    const align = Math.abs((ex[0] * dx + ex[1] * dy) / distance);
    if (align <= NEAR_PERPENDICULAR_SLOT_SIN) continue;

    const limit = (distance - separation) / align;
    if (limit < slotWidth) slotWidth = limit;
  }

  return slotWidth;
};

const applySlotFitStrategy = (
  items: Array<WorkingTickLabel>,
  strategy: IRPlotAxisTickLabelEllipsisStrategy | IRPlotAxisTickLabelWrapStrategy,
  env: TickLabelLayoutEnv,
  cache: OverlapCache,
): void => {
  const separation = strategy.separation ?? 4;
  if (!hasWorkingOverlap(items, separation, cache)) return;

  const spatialOrder = items
    .map((_item, index) => index)
    .sort((a, b) => items[a].mapped - items[b].mapped || items[a].inputIndex - items[b].inputIndex);
  const isClosed = env.geometry.closed === true;
  const { textOverflow: _baseOverflow, ...baseStyleWithoutOverflow } = env.baseStyle;
  let mutated = false;

  for (let rank = 0; rank < spatialOrder.length; rank += 1) {
    const slotWidth = calculateSpatialSlotWidth(items, spatialOrder, rank, isClosed, separation);
    if (!Number.isFinite(slotWidth)) continue;

    const effectiveMaxTextWidth =
      env.baseStyle.maxTextWidth !== undefined ? Math.min(env.baseStyle.maxTextWidth, slotWidth) : slotWidth;
    if (!Number.isFinite(effectiveMaxTextWidth) || effectiveMaxTextWidth <= 0) continue;

    const item = items[spatialOrder[rank]];
    let nextStyleOverride: AxisTextLayout['style'];
    let measureStyle: IRPlotGuideTextStyle;
    let nextMeasureKey: string;
    if (strategy.kind === AxisTickLabelAvoidKind.Ellipsis) {
      const maxLines = strategy.maxLines ?? 1;
      const textWrap = maxLines <= 1 ? 'nowrap' : 'wrap';
      const textOverflow = { mode: 'ellipsis' as const, maxLines };
      nextStyleOverride = { maxTextWidth: effectiveMaxTextWidth, textWrap, textOverflow };
      measureStyle = { ...env.baseStyle, maxTextWidth: effectiveMaxTextWidth, textWrap, textOverflow };
      nextMeasureKey = `ellipsis:${effectiveMaxTextWidth}:${textWrap}:${maxLines}`;
    } else {
      nextStyleOverride = { maxTextWidth: effectiveMaxTextWidth, textWrap: 'wrap', textOverflow: null };
      measureStyle = { ...baseStyleWithoutOverflow, maxTextWidth: effectiveMaxTextWidth, textWrap: 'wrap' };
      nextMeasureKey = `wrap:${effectiveMaxTextWidth}`;
    }

    if (item.measureKey === nextMeasureKey) continue;

    const nextSize = env.textMeasurer(buildGuideTextMeasurement(item.text, measureStyle, env.fontSize));
    const placed = env.placeAt(
      item.frame,
      nextSize,
      item.rotate,
      env.tickLabelGap + item.staggerOffset,
      item.tickLength,
    );
    item.size = nextSize;
    item.styleOverride = nextStyleOverride;
    item.measureKey = nextMeasureKey;
    item.position = placed.position;
    item.textAlign = placed.textAlign;
    mutated = true;
  }

  if (mutated) invalidateOverlapCache(cache);
};

const greedyKeepIndices = (
  boxes: ReadonlyArray<RotatedBox>,
  isClosed: boolean,
  preserveEnds: boolean,
  separation: number,
): Array<number> => {
  const count = boxes.length;
  if (count <= 1) return count === 1 ? [0] : [];

  const kept: Array<number> = [0];
  if (isClosed || !preserveEnds) {
    for (let index = 1; index < count; index += 1) {
      const candidate = boxes[index];
      if (!kept.some(keptIndex => doRotatedBoxesOverlap(boxes[keptIndex], candidate, separation))) {
        kept.push(index);
      }
    }
    return kept;
  }

  const lastIndex = count - 1;
  const lockLast = !doRotatedBoxesOverlap(boxes[0], boxes[lastIndex], separation);
  for (let index = 1; index < lastIndex; index += 1) {
    const candidate = boxes[index];
    const conflictsKept = kept.some(keptIndex => doRotatedBoxesOverlap(boxes[keptIndex], candidate, separation));
    if (!conflictsKept && (!lockLast || !doRotatedBoxesOverlap(boxes[lastIndex], candidate, separation))) {
      kept.push(index);
    }
  }
  if (lockLast) kept.push(lastIndex);
  return kept;
};

const applyHideStrategy = (
  items: Array<WorkingTickLabel>,
  strategy: IRPlotAxisTickLabelHideStrategy,
  env: TickLabelLayoutEnv,
  cache: OverlapCache,
): Array<WorkingTickLabel> => {
  const separation = strategy.separation ?? 0;
  if (!hasWorkingOverlap(items, separation, cache)) return items;

  const boxes = cachedBoxesOf(items, cache);
  const isClosed = env.geometry.closed === true;
  const preserveEnds = strategy.preserveEnds ?? true;
  const kind = strategy.strategy ?? AxisTickLabelHideStrategy.Greedy;

  if (kind === AxisTickLabelHideStrategy.Parity) {
    const count = items.length;
    const lastIndex = count - 1;
    const keepLast = !isClosed && preserveEnds && lastIndex > 0;
    for (let stride = 2; stride < count; stride *= 2) {
      const picked: Array<number> = [];
      for (let index = 0; index < count; index += stride) {
        picked.push(index);
      }
      if (keepLast && picked[picked.length - 1] !== lastIndex) {
        picked.push(lastIndex);
      }
      const pickedBoxes = picked.map(index => boxes[index]);
      if (!hasAnyRotatedBoxOverlap(pickedBoxes, separation)) {
        cache.boxes = pickedBoxes;
        cache.clearAtSeparation = separation;
        return picked.map(index => items[index]);
      }
    }
  }

  const kept = greedyKeepIndices(boxes, isClosed, preserveEnds, separation);
  cache.boxes = kept.map(index => boxes[index]);
  cache.clearAtSeparation = separation;
  return kept.map(index => items[index]);
};

const applyBoundsPolicy = (items: Array<WorkingTickLabel>, env: TickLabelLayoutEnv): Array<WorkingTickLabel> => {
  const span = env.straightSpan;
  if (span === null) return items;

  const layout = env.config.layout;
  const boundsOption = typeof layout === 'object' ? layout.bounds : undefined;
  if (boundsOption === false) return items;

  const boundsConfig = typeof boundsOption === 'object' ? boundsOption : undefined;
  const overflow = boundsConfig?.overflow ?? AxisTickLabelOverflow.Flush;
  if (overflow === AxisTickLabelOverflow.Allow) return items;

  if (overflow === AxisTickLabelOverflow.Hide) {
    const tolerance = boundsConfig?.tolerance ?? 1;
    return items.filter(item => {
      const projected = projectRotatedBoxAlongAxis(boxOf(item), span.origin, span.unitAxis);
      return projected.min >= -tolerance && projected.max <= span.length + tolerance;
    });
  }

  const [ux, uy] = span.unitAxis;
  for (const item of items) {
    const projected = projectRotatedBoxAlongAxis(boxOf(item), span.origin, span.unitAxis);
    let delta = 0;
    if (projected.max - projected.min >= span.length) {
      delta = span.length / 2 - (projected.min + projected.max) / 2;
    } else if (projected.min < 0) {
      delta = -projected.min;
    } else if (projected.max > span.length) {
      delta = span.length - projected.max;
    }
    if (delta !== 0) {
      item.position = [item.position[0] + ux * delta, item.position[1] + uy * delta];
    }
  }

  return items;
};

const effectiveAvoidStrategiesOf = (env: TickLabelLayoutEnv): ReadonlyArray<IRPlotAxisTickLabelAvoidStrategy> => {
  const layout = env.config.layout;
  const avoid = typeof layout === 'object' ? layout.avoid : undefined;
  if (avoid === false) return [];
  if (avoid !== undefined && avoid !== 'auto') return avoid;

  if (env.straightSpan !== null && Math.abs(env.straightSpan.unitAxis[0]) > Math.abs(env.straightSpan.unitAxis[1])) {
    return DEFAULT_HORIZONTAL_STRAIGHT_AVOID;
  }
  return DEFAULT_GENERIC_AVOID;
};

const toAxisTickLabelItem = (item: WorkingTickLabel, hasExplicitRotate: boolean): AxisTickLabelItem => ({
  frame: item.frame,
  tickIndex: item.tickIndex,
  text: item.text,
  position: item.position,
  size: item.size,
  ...(item.rotate !== 0 || hasExplicitRotate ? { rotate: item.rotate } : {}),
  ...(item.textAlign !== undefined ? { textAlign: item.textAlign } : {}),
  ...(item.styleOverride !== undefined ? { style: item.styleOverride } : {}),
});

/** 提取坐标轴刻度标签的显式固定旋转角（度）；未显式配置 `rotate` 或 `orientation` 时返回 `undefined` */
export const fixedAxisTickLabelRotationOf = (
  guide: IRPlotAxisGuide,
  tangent: Readonly<Vector2>,
): number | undefined => {
  const config = axisTickLabelsConfigOf(guide);
  if (config === undefined) return undefined;
  if (config.rotate !== undefined) return config.rotate;
  if (config.orientation !== undefined) {
    return snapTrigZero(calculateAxisTickLabelOrientationAngle(config.orientation, tangent));
  }

  return undefined;
};

/** 按 ADR-041 执行统一近轴端点定位、五类有序避让策略链与开放直线轴切向边界收敛 */
export const layoutTickLabels = (
  inputs: ReadonlyArray<AxisTickLabelInput>,
  context: AxisTickLabelLayoutInput,
): Array<AxisTickLabelItem> => {
  if (inputs.length === 0) return [];

  const config = axisTickLabelsConfigOf(context.guide) ?? {};
  const explicitTextAlign = context.baseStyle.textAlign;
  const straightSpan = config.layout === false ? null : openStraightSpanOf(context.geometry);
  const placeAt: TickLabelLayoutEnv['placeAt'] = (frame, size, rotate, effectiveGap, itemTickLength) => {
    const placement = context.geometry.placeTickLabel
      ? context.geometry.placeTickLabel({
          frame,
          size,
          rotate,
          tickLength: itemTickLength,
          tickLabelGap: effectiveGap,
        })
      : placeAxisTickLabelNearAxis({
          frame,
          size,
          rotate,
          tickLength: itemTickLength,
          tickLabelGap: effectiveGap,
        });
    return {
      position: placement.position,
      textAlign: explicitTextAlign ?? placement.textAlign ?? defaultNearAxisTextAlignOf(frame.normal, rotate),
    };
  };

  const env: TickLabelLayoutEnv = { ...context, config, straightSpan, placeAt };
  let working: Array<WorkingTickLabel> = inputs.map((input, inputIndex) => {
    const fixed = fixedAxisTickLabelRotationOf(context.guide, input.frame.uprightTangent ?? input.frame.tangent);
    const rotate = fixed ?? 0;
    const itemTickLength = input.tickLength ?? context.tickLength;
    const placed = placeAt(input.frame, input.size, rotate, context.tickLabelGap, itemTickLength);
    return {
      frame: input.frame,
      mapped: input.mapped,
      tickIndex: input.tickIndex,
      inputIndex,
      text: input.text,
      tickLength: itemTickLength,
      size: input.size,
      rotate,
      staggerOffset: 0,
      position: placed.position,
      textAlign: placed.textAlign,
    };
  });

  const hasExplicitRotate = config.rotate !== undefined;
  if (config.layout === false) {
    return working.map(item => toAxisTickLabelItem(item, hasExplicitRotate));
  }

  const cache: OverlapCache = { boxes: null, clearAtSeparation: -1 };
  if (working.length >= 2) {
    for (const strategy of effectiveAvoidStrategiesOf(env)) {
      if (working.length < 2) break;
      switch (strategy.kind) {
        case AxisTickLabelAvoidKind.Rotate:
          applyRotateStrategy(working, strategy, env, cache);
          break;
        case AxisTickLabelAvoidKind.Stagger:
          applyStaggerStrategy(working, strategy, env, cache);
          break;
        case AxisTickLabelAvoidKind.Ellipsis:
        case AxisTickLabelAvoidKind.Wrap:
          applySlotFitStrategy(working, strategy, env, cache);
          break;
        case AxisTickLabelAvoidKind.Hide:
          working = applyHideStrategy(working, strategy, env, cache);
          break;
      }
    }
  }

  working = applyBoundsPolicy(working, env);
  return working.map(item => toAxisTickLabelItem(item, hasExplicitRotate));
};
