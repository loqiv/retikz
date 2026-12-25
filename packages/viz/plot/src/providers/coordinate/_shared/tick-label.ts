import { DEG_TO_RAD } from '@retikz/math';
import type { AxisAlignedBounds, Position, Vector2 } from '@retikz/math';

import type { AxisTextLayout } from '../../../contract';
import type { IRPlotAxisGuide } from '../../../schemas';
import { AxisTickLabelHideStrategy, AxisTickLabelOverflow } from '../../../schemas';
import { calculateRotatedBoxSize, snapTrigZero } from '../../../shared';
import { calculateAxisTickLabelOrientationAngle } from './axis-shared';

type AxisTickLabelsToken = Exclude<NonNullable<IRPlotAxisGuide['tickLabels']>, false>;

type AxisTickLabelLayoutToken = NonNullable<AxisTickLabelsToken['layout']>;

type AxisTickLabelLayoutConfig = Exclude<AxisTickLabelLayoutToken, false>;

type TickLabelLayoutAxis = 'x' | 'y' | 'both';

type TickLabelLayoutMode = 'cartesian-x' | 'cartesian-y' | 'generic';

type TickLabelBox = {
  index: number;
  label: AxisTextLayout;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
};

type TickLabelLayoutOptions = {
  mode: TickLabelLayoutMode;
  axis: TickLabelLayoutAxis;
  axisRange?: readonly [number, number];
  sideNormal?: Readonly<Vector2>;
  autoRotateNormal?: Readonly<Vector2>;
  axisTangent?: Readonly<Vector2>;
  tickTangents?: ReadonlyArray<Readonly<Vector2>>;
};

const axisTickLabelsTokenOf = (guide: IRPlotAxisGuide): AxisTickLabelsToken | undefined =>
  guide.tickLabels !== undefined && guide.tickLabels !== false ? guide.tickLabels : undefined;

/** 解析坐标轴刻度标签的显式固定旋转角（度）；未显式配置 `rotate` 或 `orientation` 时返回 `undefined` */
export const resolveFixedAxisTickLabelRotation = (
  guide: IRPlotAxisGuide,
  axisTangent: Readonly<Vector2>,
): number | undefined => {
  const token = axisTickLabelsTokenOf(guide);
  if (token === undefined) return undefined;
  if (token.rotate !== undefined) return token.rotate;
  if (token.orientation !== undefined) {
    return snapTrigZero(calculateAxisTickLabelOrientationAngle(token.orientation, axisTangent));
  }

  return undefined;
};

/** 计算以 `item.position` 为中心的已旋转坐标轴文本块包围盒（与 Core 节点居中正文几何一致） */
export const calculateAxisTextBounds = (item: AxisTextLayout): AxisAlignedBounds => {
  const [x, y] = item.position;
  const size = calculateRotatedBoxSize(item.size, item.rotate ?? 0);

  return {
    minX: x - size.width / 2,
    maxX: x + size.width / 2,
    minY: y - size.height / 2,
    maxY: y + size.height / 2,
  };
};

const tickLabelBoxOf = (label: AxisTextLayout, index: number): TickLabelBox => {
  const bounds = calculateAxisTextBounds(label);

  return {
    index,
    label,
    x0: bounds.minX,
    x1: bounds.maxX,
    y0: bounds.minY,
    y1: bounds.maxY,
  };
};

const tickLabelBoxesOf = (labels: ReadonlyArray<AxisTextLayout>): Array<TickLabelBox> =>
  labels.map((label, index) => tickLabelBoxOf(label, index));

const doTickLabelBoxesOverlap = (
  a: TickLabelBox,
  b: TickLabelBox,
  axis: TickLabelLayoutAxis,
  separation: number,
): boolean => {
  const xOverlap = a.x0 - separation < b.x1 && a.x1 + separation > b.x0;
  const yOverlap = a.y0 - separation < b.y1 && a.y1 + separation > b.y0;
  if (axis === 'x') return xOverlap;
  if (axis === 'y') return yOverlap;

  return xOverlap && yOverlap;
};

const hasTickLabelOverlap = (boxes: ReadonlyArray<TickLabelBox>, axis: TickLabelLayoutAxis, separation = 0): boolean =>
  boxes.some((box, index) =>
    boxes.slice(0, index).some(previous => doTickLabelBoxesOverlap(previous, box, axis, separation)),
  );

const sampleTickLabelItems = <TItem>(items: ReadonlyArray<TItem>, sampleSize: number | undefined): Array<TItem> => {
  if (sampleSize === undefined || items.length <= sampleSize) return [...items];
  if (sampleSize === 1) return [items[0]];

  const last = items.length - 1;

  return Array.from({ length: sampleSize }, (_unused, index) => items[Math.round((index * last) / (sampleSize - 1))]);
};

const defaultTickLabelAutoAnglesOf = (mode: TickLabelLayoutMode): Array<number> =>
  mode === 'cartesian-x' ? [0, -30, -45, -60, -90] : [0];

const resolveAutoTickLabelRotation = (
  guide: IRPlotAxisGuide,
  labels: ReadonlyArray<AxisTextLayout>,
  layout: AxisTickLabelLayoutConfig | undefined,
  options: TickLabelLayoutOptions,
): number => {
  const token = axisTickLabelsTokenOf(guide);
  if (token?.rotate !== undefined) return token.rotate;
  if (layout?.rotate === false) return 0;

  const rotate = layout?.rotate;
  const angles = rotate?.angles ?? defaultTickLabelAutoAnglesOf(options.mode);
  const recoverWhenFailed = rotate?.recoverWhenFailed ?? true;
  if (angles.length === 0) return 0;
  if (angles.length === 1 && (angles[0] === 0 || !recoverWhenFailed)) return angles[0];

  const sampled = sampleTickLabelItems(labels, layout?.sampleSize).map((label, index) => ({
    index,
    label,
    point: label.position,
    size: label.size,
  }));

  for (const angle of angles) {
    const radians = Math.abs(angle) * DEG_TO_RAD;
    const cos = Math.abs(Math.cos(radians));
    const sin = Math.abs(Math.sin(radians));
    const boxes: Array<TickLabelBox> = sampled.map(item => {
      const halfWidth = (item.size.width * cos + item.size.height * sin) / 2;
      const halfHeight = (item.size.width * sin + item.size.height * cos) / 2;
      return {
        index: item.index,
        label: item.label,
        x0: item.point[0] - halfWidth,
        x1: item.point[0] + halfWidth,
        y0: item.point[1] - halfHeight,
        y1: item.point[1] + halfHeight,
      };
    });
    if (!hasTickLabelOverlap(boxes, options.axis)) return angle;
  }

  return recoverWhenFailed ? 0 : (angles[angles.length - 1] ?? 0);
};

const flushTickLabelBounds = (
  box: TickLabelBox,
  axis: Exclude<TickLabelLayoutAxis, 'both'>,
  range: readonly [number, number],
): AxisTextLayout => {
  const [lo, hi] = range[0] <= range[1] ? [range[0], range[1]] : [range[1], range[0]];
  const position: Position = [box.label.position[0], box.label.position[1]];
  if (axis === 'x') {
    const width = box.x1 - box.x0;
    if (width >= hi - lo) position[0] = (lo + hi) / 2;
    else if (box.x0 < lo) position[0] += lo - box.x0;
    else if (box.x1 > hi) position[0] -= box.x1 - hi;
  } else {
    const height = box.y1 - box.y0;
    if (height >= hi - lo) position[1] = (lo + hi) / 2;
    else if (box.y0 < lo) position[1] += lo - box.y0;
    else if (box.y1 > hi) position[1] -= box.y1 - hi;
  }

  return { ...box.label, position };
};

const applyTickLabelBounds = (
  boxes: ReadonlyArray<TickLabelBox>,
  axis: TickLabelLayoutAxis,
  range: readonly [number, number] | undefined,
  layout: AxisTickLabelLayoutConfig | undefined,
): Array<AxisTextLayout> => {
  if (range === undefined || axis === 'both' || layout?.bounds === false) return boxes.map(box => box.label);

  const bounds = layout?.bounds;
  const overflow = bounds?.overflow ?? AxisTickLabelOverflow.Flush;
  if (overflow === AxisTickLabelOverflow.Allow) return boxes.map(box => box.label);

  const tolerance = bounds?.tolerance ?? 1;
  const [lo, hi] = range[0] <= range[1] ? [range[0], range[1]] : [range[1], range[0]];
  if (overflow === AxisTickLabelOverflow.Hide) {
    return boxes
      .filter(box =>
        axis === 'x'
          ? box.x0 >= lo - tolerance && box.x1 <= hi + tolerance
          : box.y0 >= lo - tolerance && box.y1 <= hi + tolerance,
      )
      .map(box => box.label);
  }

  return boxes.map(box => flushTickLabelBounds(box, axis, range));
};

const hideGreedyTickLabels = (
  boxes: ReadonlyArray<TickLabelBox>,
  axis: TickLabelLayoutAxis,
  preserveEnds: boolean,
  separation: number,
): Array<AxisTextLayout> => {
  if (boxes.length <= (preserveEnds ? 2 : 1)) return boxes.map(box => box.label);

  const kept: Array<TickLabelBox> = preserveEnds ? [boxes[0]] : [];
  const last = preserveEnds ? boxes[boxes.length - 1] : undefined;

  for (const box of boxes.slice(preserveEnds ? 1 : 0, preserveEnds ? -1 : undefined)) {
    const conflicts =
      kept.some(keptBox => doTickLabelBoxesOverlap(keptBox, box, axis, separation)) ||
      (last !== undefined && doTickLabelBoxesOverlap(last, box, axis, separation));
    if (!conflicts) kept.push(box);
  }

  if (last !== undefined && !kept.includes(last)) kept.push(last);

  return kept.sort((a, b) => a.index - b.index).map(box => box.label);
};

const hideParityTickLabels = (
  boxes: ReadonlyArray<TickLabelBox>,
  axis: TickLabelLayoutAxis,
  preserveEnds: boolean,
  separation: number,
): Array<AxisTextLayout> => {
  if (!hasTickLabelOverlap(boxes, axis, separation)) return boxes.map(box => box.label);

  for (let stride = 2; stride < boxes.length; stride *= 2) {
    const picked = boxes.filter(
      (_box, index) => index % stride === 0 || (preserveEnds && (index === 0 || index === boxes.length - 1)),
    );
    if (!hasTickLabelOverlap(picked, axis, separation)) return picked.map(box => box.label);
  }

  return hideGreedyTickLabels(boxes, axis, preserveEnds, separation);
};

const fixedTickLabelRotateOf = (
  token: AxisTickLabelsToken,
  index: number,
  options: TickLabelLayoutOptions,
): number | undefined => {
  if (token.rotate !== undefined) return token.rotate;
  if (token.orientation !== undefined) {
    const tangent = options.tickTangents?.[index] ?? options.axisTangent ?? [1, 0];
    return snapTrigZero(calculateAxisTickLabelOrientationAngle(token.orientation, tangent));
  }

  return undefined;
};

const hasFixedTickLabelRotation = (token: AxisTickLabelsToken): boolean =>
  token.rotate !== undefined || token.orientation !== undefined;

const applyTickLabelHide = (
  labels: ReadonlyArray<AxisTextLayout>,
  layout: AxisTickLabelLayoutConfig | undefined,
  options: TickLabelLayoutOptions,
): Array<AxisTextLayout> => {
  if (layout?.hide === false) return [...labels];

  const hide = layout?.hide;
  const strategy = hide?.strategy ?? AxisTickLabelHideStrategy.Greedy;
  const preserveEnds = hide?.preserveEnds ?? true;
  const separation = hide?.separation ?? 0;
  const boxes = tickLabelBoxesOf(labels);
  if (strategy === AxisTickLabelHideStrategy.Parity) {
    return hideParityTickLabels(boxes, options.axis, preserveEnds, separation);
  }

  return hideGreedyTickLabels(boxes, options.axis, preserveEnds, separation);
};

const alignRotatedTickLabelEndpoint = (
  label: AxisTextLayout,
  sideNormal: Readonly<Vector2> | undefined,
): AxisTextLayout => {
  const rotate = label.rotate ?? 0;
  if (sideNormal === undefined || rotate === 0) return label;

  const size = calculateRotatedBoxSize(label.size, rotate);
  const shift = Math.abs(sideNormal[0]) > 0 ? size.width / 2 : size.height / 2;
  const [x, y] = label.position;

  return { ...label, position: [x + sideNormal[0] * shift, y + sideNormal[1] * shift] };
};

const alignAutoRotatedAlongNormal = (
  label: AxisTextLayout,
  autoRotateNormal: Readonly<Vector2> | undefined,
): AxisTextLayout => {
  const rotate = label.rotate ?? 0;
  if (autoRotateNormal === undefined || rotate === 0) return label;

  const baseSize = label.size;
  const rotated = calculateRotatedBoxSize(baseSize, rotate);
  const absX = Math.abs(autoRotateNormal[0]);
  const absY = Math.abs(autoRotateNormal[1]);
  const baseSupport = (absX * baseSize.width + absY * baseSize.height) / 2;
  const rotatedSupport = (absX * rotated.width + absY * rotated.height) / 2;
  const delta = rotatedSupport - baseSupport;
  if (Math.abs(delta) <= 1e-9) return label;

  const [x, y] = label.position;
  return { ...label, position: [x + autoRotateNormal[0] * delta, y + autoRotateNormal[1] * delta] };
};

/** 按坐标轴刻度标签布局策略执行显式方向/自动旋转、重叠隐藏与边界收敛 */
export const layoutTickLabels = (
  guide: IRPlotAxisGuide,
  labels: ReadonlyArray<AxisTextLayout>,
  options: TickLabelLayoutOptions,
): Array<AxisTextLayout> => {
  if (labels.length === 0) return [];

  const token = axisTickLabelsTokenOf(guide) ?? {};
  const layout = token.layout;
  const applyFixedRotation = (label: AxisTextLayout, index: number): AxisTextLayout => {
    const fixed = fixedTickLabelRotateOf(token, index, options);
    const shouldWriteRotate = fixed !== undefined && (token.rotate !== undefined || fixed !== 0);
    const next = shouldWriteRotate ? { ...label, rotate: fixed } : label;
    return alignRotatedTickLabelEndpoint(next, options.sideNormal);
  };

  if (layout === false) {
    return labels.map(applyFixedRotation);
  }

  const rotated = hasFixedTickLabelRotation(token)
    ? labels.map(applyFixedRotation)
    : (() => {
        const autoRotate = resolveAutoTickLabelRotation(guide, labels, layout, options);
        return labels
          .map(label => (autoRotate !== 0 ? { ...label, rotate: autoRotate } : label))
          .map(label => alignRotatedTickLabelEndpoint(label, options.sideNormal))
          .map(label => alignAutoRotatedAlongNormal(label, options.autoRotateNormal));
      })();
  if (labels.length === 1) return rotated;

  const visible = applyTickLabelHide(rotated, layout, options);
  const boundsOverflow =
    layout?.bounds === false ? undefined : (layout?.bounds?.overflow ?? AxisTickLabelOverflow.Flush);
  if (
    options.axisRange === undefined ||
    options.axis === 'both' ||
    layout?.bounds === false ||
    boundsOverflow === AxisTickLabelOverflow.Allow
  ) {
    return visible;
  }

  return applyTickLabelBounds(tickLabelBoxesOf(visible), options.axis, options.axisRange, layout);
};
