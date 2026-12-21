import { RetikzStandardError, RetikzStandardErrorCode } from '../../_shared';
import { getLatticeRangeError } from '../_shared/lattice';
import { AxesTickSourceKind } from './constants';
import { AxesSchema } from './schema';
import type { IRAxes } from './schema';
import { axesTickRangeOf, enumerateAxesTickValues, resolveAxesExtent } from './ticks';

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

type Axis = IRAxes['x'];

type Ticks = Exclude<Axis['ticks'], false | undefined>;

type TickSpacing = Extract<Ticks['source'], { kind: 'spacing' }>;

type AxisLabel = Extract<Axis['label'], { text: unknown }>;

type Origin = NonNullable<IRAxes['origin']>;

type OriginLabel = Extract<Origin['label'], { text: unknown }>;

/** 补齐默认值后的单轴刻度配置 */
export type CanonicalAxesTicks = Omit<Ticks, 'source' | 'labels' | 'side' | 'length' | 'endpointGap'> & {
  /** 刻度位置来源；采用步长模式时已补齐覆盖的半轴范围 */
  source: Exclude<Ticks['source'], TickSpacing> | Required<TickSpacing>;
  /** 刻度短线相对坐标轴伸出的方向 */
  side: NonNullable<Ticks['side']>;
  /** 刻度短线的总长度 */
  length: number;
  /** 刻度与坐标轴两端之间保留的最小距离 */
  endpointGap: number;
  /** 刻度文本标签配置；为 `false` 或省略时隐藏标签，启用时已补齐间距 */
  labels?:
    | false
    | (Exclude<Ticks['labels'], false | undefined> & {
        /** 刻度线末端到标签中心的间距 */
        offset: number;
      });
};

/** 展开轴长与标签简写、并补齐默认值后的单轴配置 */
export type CanonicalAxesAxis = Omit<Axis, 'extent' | 'line' | 'label' | 'ticks' | 'grid'> & {
  /** 已展开为显式正负半轴长度的坐标轴范围 */
  extent: Exclude<Axis['extent'], number>;
  /** 坐标轴基线配置；为 `false` 时仅隐藏基线，启用时已补齐两端箭头模式 */
  line:
    | false
    | (Exclude<Axis['line'], false | undefined> & {
        /** 坐标轴两端的箭头放置模式 */
        arrows: NonNullable<Exclude<Axis['line'], false | undefined>['arrows']>;
      });
  /** 坐标轴名称标签配置；为 `false` 时隐藏，启用时已补齐轴端位置与外延距离 */
  label:
    | false
    | (AxisLabel & {
        /** 名称标签所在的轴端方向 */
        end: NonNullable<AxisLabel['end']>;
        /** 标签中心超出所选轴端的距离 */
        offset: number;
      });
  /** 当前轴的刻度与刻度标签配置；为 `false` 或省略时隐藏刻度 */
  ticks?: false | CanonicalAxesTicks;
  /** 垂直于当前轴投影的辅助网格线配置；为 `false` 或省略时不绘制网格 */
  grid?:
    | false
    | (Exclude<Axis['grid'], false | undefined> & {
        /** 当前轴局部数学坐标系中的网格格点对齐基准 */
        offset: number;
      });
};

/** 供坐标轴编译管线消费的完整规范化配置 */
export type CanonicalAxes = Omit<IRAxes, 'x' | 'y' | 'origin'> & {
  /** 横轴的规范化配置 */
  x: CanonicalAxesAxis;
  /** 纵轴的规范化配置 */
  y: CanonicalAxesAxis;
  /** 已补齐坐标与原点标签配置的共享原点设置 */
  origin: Origin & {
    /** 横纵坐标轴交点在画布坐标系中的位置 */
    position: NonNullable<Origin['position']>;
    /** 共享原点处的静态标签配置；为 `false` 时不显示 */
    label:
      | false
      | (OriginLabel & {
          /** 原点标签中心相对交点向左下偏移的对角距离 */
          offset: number;
        });
  };
};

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
