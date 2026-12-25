import type { IRGradientStop, IRScope, IRShapeValue } from '@retikz/core';
import { categoricalColorAt, CssColorSchema, ShapeValueSchema } from '@retikz/core';
import type { ScaleDefinition } from '@retikz/data';
import { BuiltinDataScale, createDataView, FieldMeasurementType, resolveScale } from '@retikz/data';
import type { BoundsInsets, BoundsRect, NumericRange } from '@retikz/math';
import type { IRLegend, IRLegendItem, LegendDirection } from '@retikz/standard/presentation';
import { tickFormat as d3TickFormat } from 'd3-scale';

import type { AnyChannelDefinition, ChannelScaleDescriptor, MarkChannels, PositionScale } from '../../contract';
import { LegendForm } from '../../contract';
import { RetikzPlotError } from '../../error';
import type {
  CanonicalLegendGuideTokens,
  CanonicalPlotGuideTheme,
  ChannelResolveContext,
  LegendBindingResolution,
  LegendChannelEntry,
  MarkDataView,
} from '../../resolve';
import {
  createPositionScale,
  resolveGuideTicks,
  resolveLegendBinding,
  resolveLegendGuideTokens,
  resolveLegendPlacement,
  resolveMarkChannels,
} from '../../resolve';
import type { IRPlot, IRPlotLegendGuide, IRPlotMark } from '../../schemas';
import { LegendSymbolFit, PlotLayerZIndex } from '../../schemas';
import {
  buildLegendGlyph,
  buildLegendLayerScope,
  buildLegendOverlaySample,
  buildLegendRampSample,
  buildLegendTextNode,
} from '../guide';

/** 单个图例在其所在边的预留带宽或带高（用户单位），在无文字度量时采用固定估算值 */
const LEGEND_BAND_EXTENT = 80;

/** legend 与主体绘图区之间的间距（user units）；在预留带内让出，避免图例紧贴内容 */
const LEGEND_CONTENT_GAP = 24;

/** 构建 Standard Legend 正文内容时共享的只读上下文 */
type LegendContentContext = Readonly<{
  guide: IRPlotLegendGuide;
  direction: LegendDirection;
  fontSize: number;
  style: CanonicalLegendGuideTokens;
  showLabels: boolean;
  fallbackColor: string;
}>;

type ResolvedColorBinding = Extract<LegendBindingResolution, { kind: 'color' }>;
type ResolvedChannelBinding = Extract<LegendBindingResolution, { kind: 'channel' }>;

/** 计算 opacity 图例的继承颜色：汇总同一图元的 paint 通道值域与静态 paint 属性 */
const resolveOpacityLegendColor = (
  descriptors: ReadonlyArray<ChannelScaleDescriptor>,
  mark: IRPlotMark,
  defaultColor: string,
): string => {
  const colors = new Set<string>();
  for (const channel of ['color', 'fill', 'stroke'] as const) {
    const paintDescriptor = descriptors.find(descriptor => descriptor.channel === channel);
    if (paintDescriptor !== undefined) {
      const range = 'colorScale' in paintDescriptor ? paintDescriptor.colorScale.range : paintDescriptor.range;
      for (const paint of range) {
        if (paint === 'none') continue;
        colors.add(typeof paint === 'string' ? paint : 'currentColor');
      }
    } else {
      const staticPaint = mark.properties?.[channel];
      if (staticPaint !== undefined && staticPaint !== 'none') {
        colors.add(typeof staticPaint === 'string' ? staticPaint : 'currentColor');
      }
    }
  }
  return colors.size === 0 ? defaultColor : colors.size === 1 ? [...colors][0] : 'currentColor';
};

/** 收集所有 mark 在非位置通道上的字段描述符及图例样本默认色 */
export const collectChannelDescriptors = (
  node: IRPlot,
  channelCtx: ChannelResolveContext,
  markDataViews?: ReadonlyArray<MarkDataView>,
  resolveChannels?: (view: MarkDataView) => MarkChannels,
): Array<LegendChannelEntry> => {
  const out: Array<LegendChannelEntry> = [];
  const rootDataView = createDataView(channelCtx.rows, channelCtx.model);

  for (const view of markDataViews ??
    node.marks.map((mark, markIndex) => ({ markIndex, mark, dataView: rootDataView }))) {
    const markChannels =
      resolveChannels?.(view) ??
      resolveMarkChannels(view.mark, {
        ...channelCtx,
        rows: view.dataView.rows,
        model: view.dataView.model,
      });
    const descriptors = markChannels.descriptors ?? [];
    if (descriptors.length === 0) continue;

    const markDefaultColor = markChannels.defaultColor ?? channelCtx.defaultColor;
    const staticFill = view.mark.properties?.fill;
    const staticColor = view.mark.properties?.color;
    const glyphSampleColor =
      typeof staticFill === 'string' ? staticFill : typeof staticColor === 'string' ? staticColor : markDefaultColor;
    let cachedOpacityColor: string | undefined;

    for (const descriptor of descriptors) {
      if (descriptor.channel === 'shape' || descriptor.channel === 'size') {
        out.push({ descriptor, sampleColor: glyphSampleColor });
      } else if (descriptor.channel === 'opacity') {
        cachedOpacityColor ??= resolveOpacityLegendColor(descriptors, view.mark, markDefaultColor);
        out.push({ descriptor, sampleColor: cachedOpacityColor });
      } else {
        out.push({ descriptor });
      }
    }
  }

  return out;
};

/** 构造供连续色带与梯度刻度复用的归一化位置比例尺 */
const createLegendRampTickScale = (
  domain: NumericRange,
  fieldType: FieldMeasurementType | undefined,
): PositionScale => {
  const mapping = resolveScale({ kind: 'linear', domain: [...domain], range: [0, 1] }, { values: [] });
  const scale = createPositionScale(mapping, 'linear', { continuity: 'continuous', allowsBaseline: true });
  return {
    ...scale,
    tickKind:
      fieldType === FieldMeasurementType.Temporal ? FieldMeasurementType.Temporal : FieldMeasurementType.Continuous,
  };
};

/** 数值刻度取整与格式化：复用坐标轴的刻度链，将数值定义域转为包含归一化偏移与标签的刻度项 */
const buildNiceNumericTicks = (
  domain: NumericRange,
  count: number,
): Array<{ value: number; offset: number; label: string }> => {
  const [lo, hi] = domain;
  const { values, labels } = createLegendRampTickScale(domain, undefined).ticks(count);
  const span = hi - lo;

  return values.map((value, index) => {
    const numeric = typeof value === 'number' ? value : Number(value);
    return { value: numeric, offset: span === 0 ? 0.5 : (numeric - lo) / span, label: labels[index] };
  });
};

/** 按图例刻度源与格式化器生成连续色带的归一化刻度列表 */
const resolveLegendRampTicks = (
  descriptor: ChannelScaleDescriptor,
  guide: IRPlotLegendGuide,
  domain: NumericRange,
): Array<{ offset: number; label: string }> => {
  const scale = createLegendRampTickScale(domain, descriptor.fieldType);
  const ticks = resolveGuideTicks(scale, guide.ticks, guide.tickLabels === false ? undefined : guide.tickLabels);
  const span = domain[1] - domain[0];

  return ticks.values.map((value, index) => ({
    offset: span === 0 ? 0.5 : (Number(value) - domain[0]) / span,
    label: ticks.labels[index],
  }));
};

/** 按分箱边界数组生成单档区间文字标签 */
const formatBinnedIntervalLabel = (
  index: number,
  edges: ReadonlyArray<number>,
  options: Readonly<{ format?: (value: number) => string; separator: string; emptyLabel?: string }>,
): string => {
  if (edges.length === 0) return options.emptyLabel ?? 'All values';
  const format = options.format ?? String;
  const lower = index === 0 ? undefined : edges[index - 1];
  const upper = index < edges.length ? edges[index] : undefined;
  if (lower === undefined && upper !== undefined) return `< ${format(upper)}`;
  if (lower !== undefined && upper === undefined) return `≥ ${format(lower)}`;
  if (lower === undefined || upper === undefined) return options.emptyLabel ?? 'All values';
  return `${format(lower)}${options.separator}${format(upper)}`;
};

/** 构造尺寸通道符号半径适配函数，按 `symbolFit`（fit / preserve）与 `symbolScale` 缩放原始半径 */
const createRadiusFitter = (
  range: ReadonlyArray<unknown>,
  style: CanonicalLegendGuideTokens,
): ((value: number) => number) => {
  const radiusLimit = style.symbolSize / Math.SQRT2;
  const maxRadius = range.reduce<number>(
    (maximum, value) => (typeof value === 'number' ? Math.max(maximum, value) : maximum),
    0,
  );
  const fitScale =
    style.symbolFit === LegendSymbolFit.Fit && Number.isFinite(maxRadius) && maxRadius > 0
      ? Math.min(1, radiusLimit / maxRadius)
      : 1;
  return value =>
    (style.symbolFit === LegendSymbolFit.Fit ? Math.min(value * fitScale, radiusLimit) : value) * style.symbolScale;
};

/** 按 `showLabels` 决定是否附加条目标签节点，`tickLabels: false` 时直接省略 `label` */
const buildOptionalLegendLabel = (text: string, ctx: LegendContentContext) =>
  ctx.showLabels ? { label: buildLegendTextNode(text, ctx.style.label, ctx.fontSize) } : {};

/** 组装 Standard 离散条目图例内容 */
const buildLegendItemsContent = (items: Array<IRLegendItem>, ctx: LegendContentContext): IRLegend['content'] => ({
  kind: 'items',
  direction: ctx.direction,
  gap: ctx.style.gap,
  sampleGap: ctx.style.sampleGap,
  items,
});

/** 组装 Standard 连续色带图例内容，并按归一化偏移升序排列刻度 */
const buildLegendRampContent = (
  stops: Array<IRGradientStop>,
  ticks: Array<{ offset: number; label: string }>,
  ctx: LegendContentContext,
): IRLegend['content'] => ({
  kind: 'ramp',
  direction: ctx.direction,
  sampleGap: ctx.style.sampleGap,
  sample: buildLegendRampSample(ctx.direction, stops, ctx.style),
  ticks: ticks
    .map(tick => ({ offset: tick.offset, label: buildLegendTextNode(tick.label, ctx.style.label, ctx.fontSize) }))
    .sort((a, b) => a.offset - b.offset),
});

/** 消费颜色通道绑定（连续色带、分箱色块、离散色块及叠加分类符号）生成 Standard 图例内容 */
const buildColorLegendContent = (
  binding: ResolvedColorBinding,
  ctx: LegendContentContext,
): IRLegend['content'] | null => {
  const { descriptor, layers } = binding;
  const resolution = descriptor.colorScale;

  if (resolution.legendForm === LegendForm.Ramp) {
    const lo = Number(resolution.domain[0]);
    const hi = Number(resolution.domain[resolution.domain.length - 1]);
    const STOP_COUNT = 8;
    const stops = Array.from({ length: STOP_COUNT }, (_, index) => {
      const t = index / (STOP_COUNT - 1);
      return { offset: t, color: resolution.map(lo + (hi - lo) * t) ?? '' };
    });
    const ticks = ctx.showLabels ? resolveLegendRampTicks(descriptor, ctx.guide, [lo, hi]) : [];
    return buildLegendRampContent(stops, ticks, ctx);
  }

  const side = ctx.style.swatchSize;
  const buildColorLegendSample = (color: string, index: number) =>
    layers === undefined
      ? buildLegendGlyph('rectangle', side, side, color)
      : buildLegendOverlaySample(
          layers.map(({ symbol, colors }) => {
            const paint = symbol.paint ?? colors?.range[index];
            if (paint === undefined) throw new RetikzPlotError('Composite legend symbol has no resolved color');
            return { kind: symbol.kind, paint };
          }),
          side,
        );

  if (resolution.edges !== undefined) {
    const edges = resolution.edges;
    const colors = resolution.range;
    if (resolution.scaleType === BuiltinDataScale.Quantile && colors.length === 0) return null;
    if (colors.length !== edges.length + 1) {
      throw new RetikzPlotError(
        `plot: binned color legend expected ${edges.length + 1} colors for ${edges.length} thresholds, got ${colors.length}`,
      );
    }
    const format = d3TickFormat(edges[0] ?? 0, edges.at(-1) ?? 1, 10);
    const items = colors.map((color, index) => ({
      sample: buildColorLegendSample(color, index),
      ...buildOptionalLegendLabel(formatBinnedIntervalLabel(index, edges, { format, separator: '–' }), ctx),
    }));
    return buildLegendItemsContent(items, ctx);
  }

  if (resolution.scaleType === BuiltinDataScale.Quantile && resolution.domain.length === 0) return null;
  const items = resolution.domain.map((category, index) => ({
    sample: buildColorLegendSample(resolution.range[index], index),
    ...buildOptionalLegendLabel(String(category), ctx),
  }));
  return buildLegendItemsContent(items, ctx);
};

/** 消费非颜色通道绑定（symbol、size、opacity 或自定义色带/色块通道）生成 Standard 图例内容 */
const buildChannelLegendContent = (
  binding: ResolvedChannelBinding,
  ctx: LegendContentContext,
): IRLegend['content'] | null => {
  const { descriptor, legendForm, sampleColor, opacityColor } = binding;
  const { style, guide, fallbackColor } = ctx;
  const defaultColor = sampleColor ?? fallbackColor;

  if (legendForm === LegendForm.Symbol) {
    if (descriptor.scaleType === 'quantile' && descriptor.mapping?.thresholds === undefined) return null;
    if (descriptor.range.length === 0 || !descriptor.range.every(item => ShapeValueSchema.safeParse(item).success)) {
      throw new RetikzPlotError(`plot: channel "${guide.channel}" legend form "symbol" requires shape range values`);
    }
    const edges = descriptor.mapping?.thresholds;
    const source = edges === undefined ? descriptor.domain : descriptor.range;
    const items = source.map((category, index) => ({
      sample: buildLegendGlyph(
        descriptor.range[index] as IRShapeValue,
        style.symbolSize,
        style.symbolSize,
        defaultColor,
      ),
      ...buildOptionalLegendLabel(
        edges === undefined
          ? String(category)
          : formatBinnedIntervalLabel(index, edges, { separator: ' – < ', emptyLabel: 'All values' }),
        ctx,
      ),
    }));
    return buildLegendItemsContent(items, ctx);
  }

  if (descriptor.scaleType === 'quantile' && descriptor.mapping?.thresholds === undefined) return null;
  const isColorRange = descriptor.range.length > 0 && descriptor.range.every(item => typeof item === 'string');
  const isNumericRange =
    descriptor.range.length > 0 && descriptor.range.every(item => typeof item === 'number' && Number.isFinite(item));
  if (legendForm === LegendForm.Size && !isNumericRange) {
    throw new RetikzPlotError(`plot: channel "${guide.channel}" legend form "size" requires numeric range values`);
  }
  const numericMapping = descriptor.mapping;
  if (isNumericRange && numericMapping === undefined) {
    throw new RetikzPlotError(`legend for channel "${guide.channel}" requires the channel mapping`);
  }
  const isOpacityChannel =
    guide.channel === 'opacity' || guide.channel === 'opacity.fill' || guide.channel === 'opacity.stroke';
  const requireNumericLegendValue = (value: string | number | boolean | null): number => {
    const mapped = numericMapping?.map(value);
    if (
      typeof mapped !== 'number' ||
      !Number.isFinite(mapped) ||
      ((isOpacityChannel || legendForm === LegendForm.Size) && mapped < 0) ||
      (isOpacityChannel && mapped > 1)
    ) {
      throw new RetikzPlotError(`invalid numeric legend output for channel "${guide.channel}"`);
    }
    return mapped;
  };
  const numericRangeValues = descriptor.range.filter(
    (item): item is number => typeof item === 'number' && Number.isFinite(item),
  );
  const numericRangeMin = numericRangeValues.length > 0 ? Math.min(...numericRangeValues) : 0;
  const numericRangeMax = numericRangeValues.length > 0 ? Math.max(...numericRangeValues) : 1;
  const calculateSampleOpacity = (mapped: number): number => {
    if (isOpacityChannel) return mapped;
    if (numericRangeMax <= numericRangeMin) return 1;
    const normalized = (mapped - numericRangeMin) / (numericRangeMax - numericRangeMin);
    return Math.max(0.2, Math.min(1, 0.2 + normalized * 0.8));
  };
  const fitRadius = createRadiusFitter(descriptor.range, style);

  if (isNumericRange && (numericMapping?.thresholds !== undefined || descriptor.scaleType === 'ordinal')) {
    const edges = numericMapping?.thresholds;
    const source = edges === undefined ? descriptor.domain : descriptor.range;
    const items = source.map((value, index) => {
      const mapped = edges === undefined ? requireNumericLegendValue(value as string | number) : Number(value);
      const labelText =
        edges === undefined
          ? String(value)
          : formatBinnedIntervalLabel(index, edges, { separator: ' – < ', emptyLabel: 'All values' });
      const sample =
        legendForm === LegendForm.Size
          ? buildLegendGlyph('circle', fitRadius(mapped) * Math.SQRT2, fitRadius(mapped) * Math.SQRT2, defaultColor)
          : buildLegendGlyph(
              'rectangle',
              style.swatchSize,
              style.swatchSize,
              opacityColor,
              calculateSampleOpacity(mapped),
            );
      return { sample, ...buildOptionalLegendLabel(labelText, ctx) };
    });
    return buildLegendItemsContent(items, ctx);
  }

  if (legendForm === LegendForm.Size) {
    const [lo, hi] = [Number(descriptor.domain[0]), Number(descriptor.domain[descriptor.domain.length - 1])];
    const ticks = buildNiceNumericTicks([lo, hi], guide.ticks?.count ?? 3).filter(tick => tick.value > 0);
    const reps = ticks.length > 0 ? ticks : [{ value: hi, offset: 1, label: String(hi) }];
    const items = reps.map(tick => {
      const side = fitRadius(requireNumericLegendValue(tick.value)) * Math.SQRT2;
      return {
        sample: buildLegendGlyph('circle', side, side, defaultColor),
        ...buildOptionalLegendLabel(tick.label, ctx),
      };
    });
    return buildLegendItemsContent(items, ctx);
  }

  if (legendForm === LegendForm.Ramp) {
    if (!isColorRange && !isNumericRange) {
      throw new RetikzPlotError(
        `plot: channel "${guide.channel}" legend form "ramp" requires color or numeric range values`,
      );
    }
    const [lo, hi] = [Number(descriptor.domain[0]), Number(descriptor.domain[descriptor.domain.length - 1])];
    const colorMapping = descriptor.mapping;
    const stops: Array<IRGradientStop> = isColorRange
      ? colorMapping !== undefined
        ? Array.from({ length: 8 }, (_, index) => {
            const offset = index / 7;
            const sampled = colorMapping.map(lo + (hi - lo) * offset);
            if (typeof sampled !== 'string' || !CssColorSchema.safeParse(sampled).success) {
              throw new RetikzPlotError(
                `plot: color legend "${guide.channel}" received invalid ramp color at offset ${offset}`,
              );
            }
            return { offset, color: sampled };
          })
        : descriptor.range.map((color, index) => ({
            offset: descriptor.range.length === 1 ? 0 : index / (descriptor.range.length - 1),
            color: String(color),
          }))
      : Array.from({ length: 33 }, (_, index) => {
          const offset = index / 32;
          return {
            offset,
            color: opacityColor,
            opacity: calculateSampleOpacity(requireNumericLegendValue(lo + (hi - lo) * offset)),
          };
        });
    const normalizedStops =
      stops.length === 1
        ? [
            { ...stops[0], offset: 0 },
            { ...stops[0], offset: 1 },
          ]
        : stops;
    const ticks = ctx.showLabels ? resolveLegendRampTicks(descriptor, guide, [lo, hi]) : [];
    return buildLegendRampContent(normalizedStops, ticks, ctx);
  }

  if (isColorRange) {
    const items = descriptor.domain.map((category, index) => ({
      sample: buildLegendGlyph('rectangle', style.swatchSize, style.swatchSize, String(descriptor.range[index])),
      ...buildOptionalLegendLabel(String(category), ctx),
    }));
    return buildLegendItemsContent(items, ctx);
  }

  if (!isNumericRange) {
    throw new RetikzPlotError(
      `plot: channel "${guide.channel}" legend form "swatch" requires color or numeric range values`,
    );
  }

  const [lo, hi] = [Number(descriptor.domain[0]), Number(descriptor.domain[descriptor.domain.length - 1])];
  const ticks = buildNiceNumericTicks([lo, hi], guide.ticks?.count ?? 3);
  const items = ticks.map(tick => ({
    sample: buildLegendGlyph(
      'rectangle',
      style.swatchSize,
      style.swatchSize,
      opacityColor,
      calculateSampleOpacity(requireNumericLegendValue(tick.value)),
    ),
    ...buildOptionalLegendLabel(tick.label, ctx),
  }));
  return buildLegendItemsContent(items, ctx);
};

/** 据 legend guide 估算各边预留带宽供 plotArea 收窄，同侧多个图例累加 */
export const calculateLegendReserve = (legendGuides: Array<IRPlotLegendGuide>): Partial<BoundsInsets> => {
  const reserve: BoundsInsets = { right: 0, left: 0, top: 0, bottom: 0 };

  for (const guide of legendGuides) {
    reserve[resolveLegendPlacement(guide).position] += LEGEND_BAND_EXTENT;
  }

  return reserve;
};

/** 为每个 legend 在 plotArea 旁的预留 gutter 内计算位置矩形，同侧按声明序堆叠 */
export const reserveLegendBands = (
  legendGuides: Array<IRPlotLegendGuide>,
  width: number,
  height: number,
  plotArea: BoundsRect,
): Array<BoundsRect> => {
  const perSideOffset = new Map<string, number>();
  return legendGuides.map((guide): BoundsRect => {
    const { position } = resolveLegendPlacement(guide);
    const offset = perSideOffset.get(position) ?? 0;
    perSideOffset.set(position, offset + LEGEND_BAND_EXTENT);
    const plotRight = plotArea.x + plotArea.width;
    const plotBottom = plotArea.y + plotArea.height;

    switch (position) {
      case 'left':
        return { x: 4, y: plotArea.y + offset, width: Math.max(0, plotArea.x - 4 - LEGEND_CONTENT_GAP), height };
      case 'top':
        return {
          x: plotArea.x + offset,
          y: 4,
          width: LEGEND_BAND_EXTENT,
          height: Math.max(0, plotArea.y - 4 - LEGEND_CONTENT_GAP),
        };
      case 'bottom':
        return {
          x: plotArea.x + offset,
          y: plotBottom + LEGEND_CONTENT_GAP,
          width: LEGEND_BAND_EXTENT,
          height: Math.max(0, height - plotBottom - LEGEND_CONTENT_GAP),
        };
      default:
        return {
          x: plotRight + LEGEND_CONTENT_GAP,
          y: plotArea.y + offset,
          width: Math.max(0, width - plotRight - LEGEND_CONTENT_GAP),
          height,
        };
    }
  });
};

/** 生成 legend 的稳定 scope id；有 plot id 时收进对应 plot owner */
const formatLegendLayerId = (plotId: string | undefined, channel: string, index: number, count: number): string => {
  const owner = plotId === undefined ? 'legend' : `${plotId}.legend`;
  return count > 1 ? `${owner}.${channel}.${index}` : `${owner}.${channel}`;
};

/** 将图例声明解析为 Core 图例作用域并落入预留带；颜色通道存在多个未消歧比例尺时抛出错误 */
export const buildLegendLayers = (
  node: IRPlot,
  channelDescriptors: ReadonlyArray<LegendChannelEntry>,
  legendGuides: Array<IRPlotLegendGuide>,
  {
    fontSize,
    bands,
    channelRegistry,
    scaleRegistry,
    resolvedTheme,
  }: {
    fontSize: number;
    bands: Array<BoundsRect>;
    channelRegistry: ReadonlyMap<string, AnyChannelDefinition>;
    scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
    resolvedTheme: CanonicalPlotGuideTheme;
  },
): Array<IRScope> => {
  const scaleByName = new Map(node.scales.map(scale => [scale.name, scale] as const));
  const fallbackColor = categoricalColorAt(resolvedTheme.palette.categorical, 0);

  return legendGuides.flatMap((guide, legendIndex): IRScope | Array<IRScope> => {
    const band = bands[legendIndex] ?? { x: 0, y: 0, width: 0, height: 0 };
    const { direction } = resolveLegendPlacement(guide);
    const id = formatLegendLayerId(node.id, guide.channel, legendIndex, legendGuides.length);
    const style = resolveLegendGuideTokens(resolvedTheme, guide.style);
    const binding = resolveLegendBinding(guide, channelDescriptors, { scaleByName, scaleRegistry, channelRegistry });
    const ctx: LegendContentContext = {
      guide,
      direction,
      fontSize,
      style,
      showLabels: guide.tickLabels !== false,
      fallbackColor,
    };
    const content =
      binding.kind === 'color' ? buildColorLegendContent(binding, ctx) : buildChannelLegendContent(binding, ctx);
    if (content === null) return [];

    return buildLegendLayerScope({
      channel: guide.channel,
      title: guide.title,
      fontSize,
      band,
      id,
      zIndex: guide.zIndex ?? PlotLayerZIndex.Legend,
      style,
      content,
    });
  });
};
