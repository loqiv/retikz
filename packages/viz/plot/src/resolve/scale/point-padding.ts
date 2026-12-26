import { resolveBoxSpacing } from '@retikz/core';

import { getChannelScale } from '../../contract';
import { RetikzPlotError } from '../../error';
import { POINT_DEFAULT_RADIUS, SIZE_MAX_RADIUS } from '../../providers';
import type { IRPlotChannel, IRPlotPointAutoPadding, IRPlotScaleOperation } from '../../schemas';
import { PointAutoPaddingKind, PointPropertiesSchema } from '../../schemas';
import type { MarkDataView } from '../mark';

const DEFAULT_AUTO_PADDING: IRPlotPointAutoPadding = PointPropertiesSchema.shape.autoPadding.parse(undefined);

/** 一个坐标角色的图元留白需求 */
export type PointPaddingResolution = {
  /** 按最大半径确定的两端最小留白 */
  minimum: { lower: number; upper: number };
  /** 逐点策略参与者及其方向净空 */
  points: Array<{ view: MarkDataView; clearance: { lower: number; upper: number } }>;
};

/** 读取 Point 的自动策略，忽略没有节点半径语义的其它图元 */
const pointAutoPaddingOf = (view: MarkDataView): IRPlotPointAutoPadding => {
  const mark = view.mark;

  return mark.type === 'point' ? (mark.properties?.autoPadding ?? DEFAULT_AUTO_PADDING) : false;
};

/** 从常量或尺寸尺度输出上界解析半径，不遍历数据行 */
const resolveMaximumPointRadius = (
  size: IRPlotChannel | number | undefined,
  scales: ReadonlyArray<IRPlotScaleOperation>,
): number => {
  if (size === undefined) return POINT_DEFAULT_RADIUS;
  if (typeof size === 'number') return size;
  const scaleName = getChannelScale(size);
  if (scaleName === undefined) return SIZE_MAX_RADIUS;
  const scale = scales.find(candidate => candidate.name === scaleName);
  if (scale === undefined) throw new RetikzPlotError(`size channel references unknown scale "${scaleName}"`);
  const range = 'range' in scale ? scale.range : undefined;
  if (range === undefined) return SIZE_MAX_RADIUS;
  let maximum = 0;
  for (const radius of range) {
    if (typeof radius !== 'number' || !Number.isFinite(radius) || radius < 0)
      throw new RetikzPlotError(`size scale "${scaleName}" has no finite nonnegative radius upper bound`);
    maximum = Math.max(maximum, radius);
  }
  return maximum;
};

/** 按实际角色屏幕轴与输出方向汇总图元自动留白，领域默认不由 adapter 计算 */
export const resolvePointPadding = (
  views: ReadonlyArray<MarkDataView>,
  scales: ReadonlyArray<IRPlotScaleOperation>,
  { screenAxis, increasing, continuous }: { screenAxis?: 'x' | 'y'; increasing: boolean; continuous: boolean },
  maximumRadius?: (view: MarkDataView) => number,
): PointPaddingResolution => {
  const isCartesianAxis = screenAxis !== undefined;
  const result: PointPaddingResolution = { minimum: { lower: 0, upper: 0 }, points: [] };
  for (const view of views) {
    const strategy = pointAutoPaddingOf(view);
    if (strategy === false) continue;
    const kind = typeof strategy === 'string' ? strategy : strategy.kind;
    if (kind === PointAutoPaddingKind.MaxRadius && !continuous) continue;
    const authored = typeof strategy === 'string' ? undefined : strategy.clearance;
    if (
      !isCartesianAxis &&
      typeof authored === 'object' &&
      ['left', 'right', 'top', 'bottom'].some(side => Object.hasOwn(authored, side))
    ) {
      throw new RetikzPlotError(
        `mark "${view.mark.id ?? view.markIndex}" directional clearance requires Cartesian coordinates`,
      );
    }
    const spacing = resolveBoxSpacing(authored, 0);
    const start = screenAxis === 'y' ? spacing.top : spacing.left;
    const end = screenAxis === 'y' ? spacing.bottom : spacing.right;
    const clearance = { lower: increasing ? start : end, upper: increasing ? end : start };
    if (kind === PointAutoPaddingKind.PointAware) {
      result.points.push({ view, clearance });
      continue;
    }
    const mark = view.mark;

    let lowerExtent = 0;
    let upperExtent = 0;
    if (mark.type === 'point') {
      const radius =
        mark.encodings.size !== undefined &&
        getChannelScale(mark.encodings.size) !== undefined &&
        maximumRadius !== undefined
          ? maximumRadius(view)
          : resolveMaximumPointRadius(mark.encodings.size ?? mark.properties?.size, scales);
      const isTextPoint = mark.encodings.text !== undefined || mark.properties?.text !== undefined;
      const dx = isTextPoint ? 0 : (mark.properties?.dx ?? 0);
      const dy = isTextPoint ? 0 : (mark.properties?.dy ?? 0);
      if (isCartesianAxis) {
        const shift = screenAxis === 'y' ? dy : dx;
        const startExtent = Math.max(0, radius - shift);
        const endExtent = Math.max(0, radius + shift);
        lowerExtent = increasing ? startExtent : endExtent;
        upperExtent = increasing ? endExtent : startExtent;
      } else {
        const isotropic = radius + Math.hypot(dx, dy);
        lowerExtent = isotropic;
        upperExtent = isotropic;
      }
    }
    result.minimum.lower = Math.max(result.minimum.lower, lowerExtent + clearance.lower);
    result.minimum.upper = Math.max(result.minimum.upper, upperExtent + clearance.upper);
  }
  return result;
};
