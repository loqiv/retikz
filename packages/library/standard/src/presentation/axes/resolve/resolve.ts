import { RetikzStandardError, RetikzStandardErrorCode } from '../../../_shared';
import { getLatticeRangeError } from '../../_shared/lattice';
import { AxesTickSourceKind } from '../constants';
import { AxesSchema } from '../schema';
import type { IRAxes } from '../schema';
import { axesTickRangeOf, enumerateAxesTickValues, resolveAxesExtent } from '../ticks';
import type { CanonicalAxes, CanonicalAxesAxis, CanonicalAxesTicks } from './types';

const axisSchema = AxesSchema.shape.x;
const labelSchema = axisSchema.shape.label.unwrap().options[2];
const tickSchema = axisSchema.shape.ticks.unwrap().options[1].shape;
const DEFAULT_ORIGIN = AxesSchema.shape.origin.parse(undefined);
const DEFAULT_ORIGIN_LABEL_OFFSET = AxesSchema.shape.origin
  .unwrap()
  .shape.label.unwrap()
  .options[2].shape.offset.parse(undefined);

const DEFAULT_TICK_SIDE = tickSchema.side.parse(undefined);
const DEFAULT_TICK_LENGTH = tickSchema.length.parse(undefined);
const DEFAULT_ENDPOINT_GAP = tickSchema.endpointGap.parse(undefined);
const DEFAULT_TICK_EXTENT = tickSchema.source.options[0].shape.extent.parse(undefined);
const DEFAULT_TICK_LABEL_OFFSET = tickSchema.labels.unwrap().options[1].shape.offset.parse(undefined);
const DEFAULT_ARROWS = axisSchema.shape.line.unwrap().options[1].shape.arrows.parse(undefined);
const DEFAULT_LABEL_END = labelSchema.shape.end.parse(undefined);
const DEFAULT_LABEL_OFFSET = labelSchema.shape.offset.parse(undefined);
const DEFAULT_GRID_OFFSET = axisSchema.shape.grid.unwrap().options[1].shape.offset.parse(undefined);

/** 校验默认值展开后才能确定的单轴约束（格点数量上限与刻度标签命中检查），不满足时抛出 `ResolveInvalid` 错误 */
const assertDefaultDependentValues = (source: IRAxes['x'], axis: CanonicalAxesAxis, key: string): void => {
  const throwAxesResolveError = (message: string, path: Array<string | number>): never => {
    throw new RetikzStandardError({
      code: RetikzStandardErrorCode.ResolveInvalid,
      message,
      details: { path: [key, ...path] },
    });
  };

  if (axis.grid && source.grid && source.grid.offset === undefined) {
    const error = getLatticeRangeError({
      min: -axis.extent.negative,
      max: axis.extent.positive,
      spacing: axis.grid.spacing,
      origin: axis.grid.offset,
      includeBoundary: false,
    });
    if (error !== undefined) throwAxesResolveError(error, ['grid', 'spacing']);
  }

  if (!axis.ticks || !source.ticks) return;

  const ticks = axis.ticks;
  if (
    ticks.source.kind === AxesTickSourceKind.Spacing &&
    source.ticks.source.kind === AxesTickSourceKind.Spacing &&
    source.ticks.source.extent === undefined
  ) {
    const error = getLatticeRangeError({
      ...axesTickRangeOf(axis.extent, ticks.source.extent),
      spacing: ticks.source.spacing,
      origin: 0,
      includeBoundary: false,
    });
    if (error !== undefined) throwAxesResolveError(error, ['ticks', 'source', 'spacing']);
  }

  if (ticks.labels) {
    const values = enumerateAxesTickValues(ticks.source, axis.extent, ticks.endpointGap);
    ticks.labels.entries.forEach((entry, index) => {
      if (
        !values.some(
          value =>
            Math.abs(value - entry.value) <= Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(entry.value)) * 8,
        )
      ) {
        throwAxesResolveError('Tick label values must refer to an emitted tick.', [
          'ticks',
          'labels',
          'entries',
          index,
          'value',
        ]);
      }
    });
  }
};

/** 规范化单条坐标轴配置并补齐默认值（未设轴标签时默认使用轴标识），随后触发默认值相关约束校验；不合法时抛出 `ResolveInvalid` 错误 */
const resolveAxis = (source: IRAxes['x'], key: 'x' | 'y'): CanonicalAxesAxis => {
  const label = source.label ?? key;
  const rawTicks = source.ticks;
  const ticks: CanonicalAxesTicks | false | undefined = rawTicks && {
    ...rawTicks,
    side: rawTicks.side ?? DEFAULT_TICK_SIDE,
    length: rawTicks.length ?? DEFAULT_TICK_LENGTH,
    endpointGap: rawTicks.endpointGap ?? DEFAULT_ENDPOINT_GAP,
    source:
      rawTicks.source.kind === AxesTickSourceKind.Spacing
        ? {
            ...rawTicks.source,
            extent: rawTicks.source.extent ?? DEFAULT_TICK_EXTENT,
          }
        : rawTicks.source,
    labels: rawTicks.labels && {
      ...rawTicks.labels,
      offset: rawTicks.labels.offset ?? DEFAULT_TICK_LABEL_OFFSET,
    },
  };
  const canonical: CanonicalAxesAxis = {
    ...source,
    extent: resolveAxesExtent(source.extent),
    line:
      source.line === false
        ? false
        : {
            ...source.line,
            arrows: source.line?.arrows ?? DEFAULT_ARROWS,
          },
    label:
      label === false
        ? false
        : typeof label === 'object' && !Array.isArray(label) && 'text' in label
          ? {
              ...label,
              end: label.end ?? DEFAULT_LABEL_END,
              offset: label.offset ?? DEFAULT_LABEL_OFFSET,
            }
          : {
              text: label,
              end: DEFAULT_LABEL_END,
              offset: DEFAULT_LABEL_OFFSET,
            },
    grid: source.grid && {
      ...source.grid,
      offset: source.grid.offset ?? DEFAULT_GRID_OFFSET,
    },
    ticks,
  };
  assertDefaultDependentValues(source, canonical, key);

  return canonical;
};

/** 将坐标轴原始输入规范化为供下沉编译使用的完整配置，补齐原点与双轴默认值；默认值相关校验失败时抛出 `ResolveInvalid` 错误 */
export const resolveAxes = (source: IRAxes): CanonicalAxes => {
  const label = source.origin?.label ?? DEFAULT_ORIGIN.label;

  return {
    ...source,
    x: resolveAxis(source.x, 'x'),
    y: resolveAxis(source.y, 'y'),
    origin: {
      ...source.origin,
      position: source.origin?.position ?? [...DEFAULT_ORIGIN.position],
      label:
        label === false
          ? false
          : typeof label === 'object' && !Array.isArray(label) && 'text' in label
            ? { ...label, offset: label.offset ?? DEFAULT_ORIGIN_LABEL_OFFSET }
            : { text: label, offset: DEFAULT_ORIGIN_LABEL_OFFSET },
    },
  };
};
