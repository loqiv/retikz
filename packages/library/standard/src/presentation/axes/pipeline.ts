import type { IRNode, IRPath, IRPosition, IRScope, IRTextBlock } from '@retikz/core';

import { enumerateLattice } from '../_shared/lattice';
import type { IRStandardPathStrokeStyle } from '../_shared/path-style';
import { AxesArrowMode, AxesLabelEnd, AxesTickSide } from './constants';
import type { CanonicalAxes } from './resolve';
import { resolveAxes } from './resolve';
import type { IRAxes } from './schema';
import { enumerateAxesTickValues } from './ticks';

type AxesChild = IRPath | IRNode;

type AxesAxis = CanonicalAxes['x'];

type AxesTicks = Exclude<AxesAxis['ticks'], false | undefined>;

type AxesTickLabels = Exclude<AxesTicks['labels'], false | undefined>;

type AxesTextStyle = NonNullable<AxesTickLabels['style']>;

type AxesAxisLabel = Exclude<AxesAxis['label'], false>;

type AxesOriginLabel = Exclude<CanonicalAxes['origin']['label'], false>;

/** 按伸出侧策略将刻度总长度分配到轴线正负两侧 */
const calculateTickSideLengths = (side: AxesTicks['side'], length: number): { negative: number; positive: number } => {
  switch (side) {
    case AxesTickSide.Positive:
      return { negative: 0, positive: length };
    case AxesTickSide.Negative:
      return { negative: length, positive: 0 };
    default:
      return { negative: length / 2, positive: length / 2 };
  }
};

/** 创建单段直线核心路径，并拆分 `zIndex` 与描边样式 */
const createLinePath = (from: IRPosition, to: IRPosition, style: IRStandardPathStrokeStyle | undefined): IRPath => {
  const { zIndex, ...appearance } = style ?? {};
  return {
    ...(zIndex === undefined ? {} : { zIndex }),
    ...(style === undefined ? {} : { style: appearance }),
    type: 'path',
    children: [
      { type: 'step', kind: 'move', to: from },
      { type: 'step', kind: 'line', to },
    ],
  };
};

/** 为指定坐标轴生成全部刻度短线并追加到子图元列表；横轴向右递增、纵轴向上递增（画布 Y 递减） */
const appendAxisTicks = (
  children: Array<AxesChild>,
  axisName: 'x' | 'y',
  axis: AxesAxis,
  extentInput: AxesAxis['extent'],
  origin: IRPosition,
): void => {
  if (axis.ticks === undefined || axis.ticks === false) return;

  const ticks = axis.ticks;
  const [originX, originY] = origin;
  const tickLengths = calculateTickSideLengths(ticks.side, ticks.length);
  enumerateAxesTickValues(ticks.source, extentInput, ticks.endpointGap).forEach(value => {
    if (axisName === 'x') {
      const x = originX + value;
      children.push(
        createLinePath([x, originY - tickLengths.positive], [x, originY + tickLengths.negative], ticks.style),
      );
    } else {
      const y = originY - value;
      children.push(
        createLinePath([originX - tickLengths.negative, y], [originX + tickLengths.positive, y], ticks.style),
      );
    }
  });
};

/** 创建无描边且内边距为零的坐标轴相关文本节点（轴名、刻度值或原点文字） */
const createTextNode = (position: IRPosition, text: IRTextBlock, style: AxesTextStyle | undefined): IRNode => ({
  type: 'node',
  position,
  text,
  zIndex: 1,
  style: { ...style, strokeWidth: 0 },
  layout: { padding: 0 },
});

/** 为指定坐标轴生成静态刻度标签并追加到子图元列表，排布于刻度负侧外沿并保留 `offset` 间距 */
const appendTickLabels = (
  children: Array<AxesChild>,
  axisName: 'x' | 'y',
  axis: AxesAxis,
  origin: IRPosition,
): void => {
  const ticks = axis.ticks;
  if (ticks === undefined || ticks === false) return;

  const labels = ticks.labels;
  if (labels === undefined || labels === false) return;

  const [originX, originY] = origin;
  const distance = calculateTickSideLengths(ticks.side, ticks.length).negative + labels.offset;
  labels.entries.forEach(entry => {
    const position: IRPosition =
      axisName === 'x' ? [originX + entry.value, originY + distance] : [originX - distance, originY - entry.value];
    children.push(createTextNode(position, entry.text, labels.style));
  });
};

/** 在选定轴端外侧创建坐标轴名称标签节点 */
const createAxisLabel = (
  axisName: 'x' | 'y',
  label: AxesAxisLabel,
  origin: IRPosition,
  extent: { negative: number; positive: number },
): IRNode => {
  const resolved = label;
  const direction = resolved.end === AxesLabelEnd.Positive ? 1 : -1;
  const length = resolved.end === AxesLabelEnd.Positive ? extent.positive : extent.negative;
  const [originX, originY] = origin;
  const position: IRPosition =
    axisName === 'x'
      ? [originX + direction * (length + resolved.offset), originY]
      : [originX, originY - direction * (length + resolved.offset)];

  return createTextNode(position, resolved.text, resolved.style);
};

/** 创建从负端到正端的坐标轴基线路径，并按箭头模式合并共享与端点专属箭头样式 */
const createAxisPath = (from: IRPosition, to: IRPosition, line: Exclude<AxesAxis['line'], false>): IRPath => {
  const { start, end, ...shared } = line.arrowDetail ?? {};
  const arrow: IRPath['arrow'] =
    line.arrows === AxesArrowMode.None
      ? undefined
      : {
          ...(line.arrows === AxesArrowMode.Both || line.arrows === AxesArrowMode.Negative
            ? { start: { ...shared, ...start } }
            : {}),
          ...(line.arrows === AxesArrowMode.Both || line.arrows === AxesArrowMode.Positive
            ? { end: { ...shared, ...end } }
            : {}),
        };
  return { ...createLinePath(from, to, line.style), ...(arrow === undefined ? {} : { arrow }) };
};

/**
 * 将坐标轴复合图元编译为核心路径与文本节点组成的作用域
 * @description 按辅助网格、坐标轴基线、刻度短线、刻度标签、轴名称标签与原点标签的顺序生成子图元，
 * 并将横纵轴数学方向映射到画布坐标系（横轴向右为正，纵轴向上为正）
 * @param axes 持久化的坐标轴复合图元输入
 * @returns 包含全部坐标轴图元的核心 `Scope`
 * @throws {RetikzStandardError} 规范化校验失败时抛出 `ResolveInvalid` 错误，或格点枚举越界时抛出 `SchemaInvariant` 错误
 */
export const lowerAxes = (axes: IRAxes): IRScope => {
  const createOriginLabel = (label: AxesOriginLabel, origin: IRPosition): IRNode => {
    const resolved = label;
    return createTextNode([origin[0] - resolved.offset, origin[1] + resolved.offset], resolved.text, resolved.style);
  };

  const { namespace: _namespace, type: _type, origin, x, y, ...scopeProps } = resolveAxes(axes);
  void _namespace;
  void _type;
  const children: Array<AxesChild> = [];
  const [originX, originY] = origin.position;
  const extentX = x.extent;
  const extentY = y.extent;
  const minX = originX - extentX.negative;
  const maxX = originX + extentX.positive;
  const minY = originY - extentY.positive;
  const maxY = originY + extentY.negative;

  const xGrid = x.grid;
  if (xGrid !== undefined && xGrid !== false) {
    enumerateLattice({
      min: -extentX.negative,
      max: extentX.positive,
      spacing: xGrid.spacing,
      origin: xGrid.offset,
      includeBoundary: false,
    }).forEach(line => {
      children.push(createLinePath([originX + line.value, minY], [originX + line.value, maxY], xGrid.style));
    });
  }

  const yGrid = y.grid;
  if (yGrid !== undefined && yGrid !== false) {
    enumerateLattice({
      min: -extentY.negative,
      max: extentY.positive,
      spacing: yGrid.spacing,
      origin: yGrid.offset,
      includeBoundary: false,
    }).forEach(line => {
      const lineY = originY - line.value;
      children.push(createLinePath([minX, lineY], [maxX, lineY], yGrid.style));
    });
  }

  if (x.line !== false) {
    children.push(createAxisPath([minX, originY], [maxX, originY], x.line));
  }

  if (y.line !== false) {
    children.push(createAxisPath([originX, maxY], [originX, minY], y.line));
  }

  appendAxisTicks(children, 'x', x, x.extent, origin.position);
  appendAxisTicks(children, 'y', y, y.extent, origin.position);

  appendTickLabels(children, 'x', x, origin.position);
  appendTickLabels(children, 'y', y, origin.position);

  if (x.label !== false) {
    children.push(createAxisLabel('x', x.label, origin.position, extentX));
  }

  if (y.label !== false) {
    children.push(createAxisLabel('y', y.label, origin.position, extentY));
  }

  if (origin.label !== false) {
    children.push(createOriginLabel(origin.label, origin.position));
  }

  return { type: 'scope', ...scopeProps, children };
};
