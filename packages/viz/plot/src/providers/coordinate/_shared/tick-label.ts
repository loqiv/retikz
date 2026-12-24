import type { IRNode, TextBlockMeasurer, TextBlockMetrics } from '@retikz/core';
import { DEG_TO_RAD } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import type { IRPlotAxisGuide } from '../../../schemas';
import { AxisTickLabelHideStrategy, AxisTickLabelOverflow } from '../../../schemas';
import { buildNodeTextMeasurement, calculateRotatedBoxSize, snapTrigZero } from '../../../shared';
import { calculateAxisTickLabelOrientationAngle } from './axis-shared';

type AxisTickLabelsToken = Exclude<NonNullable<IRPlotAxisGuide['tickLabels']>, false>;

type AxisTickLabelLayoutToken = NonNullable<AxisTickLabelsToken['layout']>;

type AxisTickLabelLayoutConfig = Exclude<AxisTickLabelLayoutToken, false>;

type TickLabelLayoutAxis = 'x' | 'y' | 'both';

type TickLabelLayoutMode = 'cartesian-x' | 'cartesian-y' | 'generic';

type TickLabelBox = {
  index: number;
  node: IRNode;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
};

type TickLabelLayoutOptions = {
  textMeasurer: TextBlockMeasurer;
  fontSize: number;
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

/** 解析坐标轴刻度标签的显式固定旋转角（度）；未显式配置 rotate 或 orientation 时返回 undefined */
export const resolveFixedAxisTickLabelRotation = (
  guide: IRPlotAxisGuide,
  axisTangent: Readonly<Vector2>,
): number | undefined => {
  const token = axisTickLabelsTokenOf(guide);
  if (token === undefined) return undefined;
  if (token.rotate !== undefined) return token.rotate;
  if (token.orientation !== undefined)
    return snapTrigZero(calculateAxisTickLabelOrientationAngle(token.orientation, axisTangent));

  return undefined;
};

/** 测量节点的未旋转文本块尺寸；无正文时返回零尺寸 */
const measureNodeTextSize = (
  node: IRNode,
  fontSize: number,
  measure: TextBlockMeasurer,
): { width: number; height: number } => {
  const measurement = buildNodeTextMeasurement(node, fontSize);
  return measurement === undefined ? { width: 0, height: 0 } : measure(measurement);
};

/** 计算文本节点按指定角度旋转后的轴对齐包围盒尺寸 */
export const measureRotatedLabelSize = (
  node: IRNode,
  fontSize: number,
  rotate: number,
  measure: TextBlockMeasurer,
): { width: number; height: number } => calculateRotatedBoxSize(measureNodeTextSize(node, fontSize, measure), rotate);

/** 提取节点的二维数值坐标，非数值坐标时回退 `[0, 0]` */
export const nodePointOf = (node: IRNode): Position => {
  const position = node.position;
  return Array.isArray(position) && typeof position[0] === 'number' && typeof position[1] === 'number'
    ? [position[0], position[1]]
    : [0, 0];
};

/** 在单次刻度标签布局内复用未旋转文本块尺寸，避免旋转、对齐、隐藏与边界收敛阶段重复排版 */
type NodeSizeLookup = (node: IRNode) => TextBlockMetrics;

const tickLabelBoxOf = (node: IRNode, index: number, sizeOf: NodeSizeLookup): TickLabelBox => {
  const [x, y] = nodePointOf(node);
  const size = calculateRotatedBoxSize(sizeOf(node), node.rotate ?? 0);

  return {
    index,
    node,
    x0: x - size.width / 2,
    x1: x + size.width / 2,
    y0: y - size.height / 2,
    y1: y + size.height / 2,
  };
};

const tickLabelBoxesOf = (nodes: ReadonlyArray<IRNode>, sizeOf: NodeSizeLookup): Array<TickLabelBox> =>
  nodes.map((node, index) => tickLabelBoxOf(node, index, sizeOf));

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
  nodes: ReadonlyArray<IRNode>,
  layout: AxisTickLabelLayoutConfig | undefined,
  options: TickLabelLayoutOptions,
  sizeOf: NodeSizeLookup,
): number => {
  const token = axisTickLabelsTokenOf(guide);
  if (token?.rotate !== undefined) return token.rotate;
  if (layout?.rotate === false) return 0;

  const rotate = layout?.rotate;
  const angles = rotate?.angles ?? defaultTickLabelAutoAnglesOf(options.mode);
  const recoverWhenFailed = rotate?.recoverWhenFailed ?? true;
  if (angles.length === 0) return 0;
  if (angles.length === 1 && (angles[0] === 0 || !recoverWhenFailed)) return angles[0];

  const sampled = sampleTickLabelItems(nodes, layout?.sampleSize).map((node, index) => ({
    index,
    node,
    point: nodePointOf(node),
    size: sizeOf(node),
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
        node: item.node,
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
): IRNode => {
  const [lo, hi] = range[0] <= range[1] ? [range[0], range[1]] : [range[1], range[0]];
  const position: Position = nodePointOf(box.node);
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

  return { ...box.node, position };
};

const applyTickLabelBounds = (
  boxes: ReadonlyArray<TickLabelBox>,
  axis: TickLabelLayoutAxis,
  range: readonly [number, number] | undefined,
  layout: AxisTickLabelLayoutConfig | undefined,
): Array<IRNode> => {
  if (range === undefined || axis === 'both' || layout?.bounds === false) return boxes.map(box => box.node);

  const bounds = layout?.bounds;
  const overflow = bounds?.overflow ?? AxisTickLabelOverflow.Flush;
  if (overflow === AxisTickLabelOverflow.Allow) return boxes.map(box => box.node);

  const tolerance = bounds?.tolerance ?? 1;
  const [lo, hi] = range[0] <= range[1] ? [range[0], range[1]] : [range[1], range[0]];
  if (overflow === AxisTickLabelOverflow.Hide) {
    return boxes
      .filter(box =>
        axis === 'x'
          ? box.x0 >= lo - tolerance && box.x1 <= hi + tolerance
          : box.y0 >= lo - tolerance && box.y1 <= hi + tolerance,
      )
      .map(box => box.node);
  }

  return boxes.map(box => flushTickLabelBounds(box, axis, range));
};

const hideGreedyTickLabels = (
  boxes: ReadonlyArray<TickLabelBox>,
  axis: TickLabelLayoutAxis,
  preserveEnds: boolean,
  separation: number,
): Array<IRNode> => {
  if (boxes.length <= (preserveEnds ? 2 : 1)) return boxes.map(box => box.node);

  const kept: Array<TickLabelBox> = preserveEnds ? [boxes[0]] : [];
  const last = preserveEnds ? boxes[boxes.length - 1] : undefined;

  for (const box of boxes.slice(preserveEnds ? 1 : 0, preserveEnds ? -1 : undefined)) {
    const conflicts =
      kept.some(keptBox => doTickLabelBoxesOverlap(keptBox, box, axis, separation)) ||
      (last !== undefined && doTickLabelBoxesOverlap(last, box, axis, separation));
    if (!conflicts) kept.push(box);
  }

  if (last !== undefined && !kept.includes(last)) kept.push(last);

  return kept.sort((a, b) => a.index - b.index).map(box => box.node);
};

const hideParityTickLabels = (
  boxes: ReadonlyArray<TickLabelBox>,
  axis: TickLabelLayoutAxis,
  preserveEnds: boolean,
  separation: number,
): Array<IRNode> => {
  if (!hasTickLabelOverlap(boxes, axis, separation)) return boxes.map(box => box.node);

  for (let stride = 2; stride < boxes.length; stride *= 2) {
    const picked = boxes.filter(
      (_box, index) => index % stride === 0 || (preserveEnds && (index === 0 || index === boxes.length - 1)),
    );
    if (!hasTickLabelOverlap(picked, axis, separation)) return picked.map(box => box.node);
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
  nodes: ReadonlyArray<IRNode>,
  layout: AxisTickLabelLayoutConfig | undefined,
  options: TickLabelLayoutOptions,
  sizeOf: NodeSizeLookup,
): Array<IRNode> => {
  if (layout?.hide === false) return [...nodes];

  const hide = layout?.hide;
  const strategy = hide?.strategy ?? AxisTickLabelHideStrategy.Greedy;
  const preserveEnds = hide?.preserveEnds ?? true;
  const separation = hide?.separation ?? 0;
  const boxes = tickLabelBoxesOf(nodes, sizeOf);
  if (strategy === AxisTickLabelHideStrategy.Parity)
    return hideParityTickLabels(boxes, options.axis, preserveEnds, separation);

  return hideGreedyTickLabels(boxes, options.axis, preserveEnds, separation);
};

const alignRotatedTickLabelEndpoint = (
  node: IRNode,
  sideNormal: Readonly<Vector2> | undefined,
  sizeOf: NodeSizeLookup,
): IRNode => {
  const rotate = node.rotate ?? 0;
  if (sideNormal === undefined || rotate === 0) return node;

  const size = calculateRotatedBoxSize(sizeOf(node), rotate);
  const shift = Math.abs(sideNormal[0]) > 0 ? size.width / 2 : size.height / 2;
  const [x, y] = nodePointOf(node);

  return { ...node, position: [x + sideNormal[0] * shift, y + sideNormal[1] * shift] };
};

const alignAutoRotatedAlongNormal = (
  node: IRNode,
  autoRotateNormal: Readonly<Vector2> | undefined,
  sizeOf: NodeSizeLookup,
): IRNode => {
  const rotate = node.rotate ?? 0;
  if (autoRotateNormal === undefined || rotate === 0) return node;

  const baseSize = sizeOf(node);
  const rotated = calculateRotatedBoxSize(baseSize, rotate);
  const absX = Math.abs(autoRotateNormal[0]);
  const absY = Math.abs(autoRotateNormal[1]);
  const baseSupport = (absX * baseSize.width + absY * baseSize.height) / 2;
  const rotatedSupport = (absX * rotated.width + absY * rotated.height) / 2;
  const delta = rotatedSupport - baseSupport;
  if (Math.abs(delta) <= 1e-9) return node;

  const [x, y] = nodePointOf(node);
  return { ...node, position: [x + autoRotateNormal[0] * delta, y + autoRotateNormal[1] * delta] };
};

/** 按坐标轴刻度标签布局策略执行显式方向/自动旋转、重叠隐藏与边界收敛 */
export const layoutTickLabelNodes = (
  guide: IRPlotAxisGuide,
  nodes: ReadonlyArray<IRNode>,
  options: TickLabelLayoutOptions,
): Array<IRNode> => {
  if (nodes.length === 0) return [];

  const sizeByNode = new Map<IRNode, TextBlockMetrics>();
  const getOrMeasureNodeTextSize: NodeSizeLookup = node => {
    const cached = sizeByNode.get(node);
    if (cached !== undefined) return cached;
    const measured = measureNodeTextSize(node, options.fontSize, options.textMeasurer);
    sizeByNode.set(node, measured);
    return measured;
  };
  const cloneWithSize = (node: IRNode, next: IRNode): IRNode => {
    const cached = sizeByNode.get(node);
    if (cached !== undefined) sizeByNode.set(next, cached);
    return next;
  };

  const token = axisTickLabelsTokenOf(guide) ?? {};
  const layout = token.layout;
  const applyFixedRotation = (node: IRNode, index: number): IRNode => {
    const fixed = fixedTickLabelRotateOf(token, index, options);
    const shouldWriteRotate = fixed !== undefined && (token.rotate !== undefined || fixed !== 0);
    const next = shouldWriteRotate ? cloneWithSize(node, { ...node, rotate: fixed }) : node;
    return cloneWithSize(next, alignRotatedTickLabelEndpoint(next, options.sideNormal, getOrMeasureNodeTextSize));
  };

  if (layout === false) {
    return nodes.map(applyFixedRotation);
  }

  const rotated = hasFixedTickLabelRotation(token)
    ? nodes.map(applyFixedRotation)
    : (() => {
        const autoRotate = resolveAutoTickLabelRotation(guide, nodes, layout, options, getOrMeasureNodeTextSize);
        return nodes
          .map(node => cloneWithSize(node, { ...node, ...(autoRotate !== 0 ? { rotate: autoRotate } : {}) }))
          .map(node =>
            cloneWithSize(node, alignRotatedTickLabelEndpoint(node, options.sideNormal, getOrMeasureNodeTextSize)),
          )
          .map(node =>
            cloneWithSize(node, alignAutoRotatedAlongNormal(node, options.autoRotateNormal, getOrMeasureNodeTextSize)),
          );
      })();
  if (nodes.length === 1) return rotated;

  const visible = applyTickLabelHide(rotated, layout, options, getOrMeasureNodeTextSize);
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

  return applyTickLabelBounds(
    tickLabelBoxesOf(visible, getOrMeasureNodeTextSize),
    options.axis,
    options.axisRange,
    layout,
  );
};
