import type { IRPaintValue } from '@retikz/core';
import { coerceTimestamp, readFieldPath, FieldMeasurementType, BuiltinCategoryOrderMode } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type { ChannelScaleResolveContext, MarkChannelDefinition, ChannelPaletteContext } from '../../../contract';
import {
  channelField,
  channelScale,
  markChannelEncoding,
  markProperty,
  ChannelDefinitionKind,
  isBuiltinScaleOperation,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotChannel, IRPlotMark, IRPlotScaleOperation } from '../../../schemas';
import { BuiltinPlotScale } from '../../../schemas';
import { authoredMarkProperty } from '../../../shared';
import { reportChannelRowFailure } from '../_shared';

/** 颜色通道 definition 的名称、取值与图例配置 */
export type ColorChannelDefinitionOptions = {
  /** 创建的颜色类通道名称 */
  channel: string;
  /** 从 mark 中读取该通道的绑定 */
  pick: (mark: IRPlotMark) => IRPlotChannel | undefined;
  /** 无有效字段编码时使用的固定 paint 属性 */
  property?: (mark: IRPlotMark) => IRPaintValue | undefined;
  /** 编码行值缺失或非法时回退的固定 paint 属性 */
  fallback?: (mark: IRPlotMark) => IRPaintValue | undefined;
};

const colorResolveContext = (
  fieldType: FieldMeasurementType | undefined,
  resolveColorScheme: (name: string) => (t: number) => string,
  palette: ChannelPaletteContext | undefined,
): ChannelScaleResolveContext => ({
  fieldType,
  toNumber: value => (isFiniteNumber(value) ? value : undefined),
  coerceTimestamp,
  resolveColorScheme,
  defaultColors: palette?.categorical,
  defaultSequentialScheme: palette?.sequential,
  defaultDivergingScheme: palette?.diverging,
});

/**
 * 创建颜色类图元通道定义（如 `color`、`fill`、`stroke`）
 * @description 存在字段编码时经通道比例尺取色（连续或时间字段须显式引用颜色比例尺）；未绑定编码时回退读取固定属性
 * @param options 通道名称、绑定读取函数与固定 paint 属性读取函数
 * @returns 使用颜色比例尺解析字段的图元通道定义
 */
export const createColorChannelDefinition = (
  options: ColorChannelDefinitionOptions,
): MarkChannelDefinition<IRPaintValue> => ({
  channel: options.channel,
  kind: ChannelDefinitionKind.Mark,
  resolve: (ctx, mark) => {
    const channel = options.pick(mark);
    if (channel === undefined) {
      const property = options.property?.(mark);
      return property === undefined ? undefined : { resolver: () => property, defaultValue: property };
    }
    const field = channelField(channel);
    const scaleName = channelScale(channel);
    const definition = ctx.model.find(candidate => candidate.name === field);
    const colorFieldType = definition?.type;
    if (
      (colorFieldType === FieldMeasurementType.Continuous || colorFieldType === FieldMeasurementType.Temporal) &&
      scaleName === undefined
    ) {
      throw new RetikzPlotError(
        `plot: continuous/temporal ${options.channel} field "${field}" requires an explicit sequential/diverging/quantize/threshold/quantile color scale reference`,
      );
    }

    let scaleOperation: IRPlotScaleOperation;
    if (scaleName !== undefined) {
      const found = ctx.node.scales.find(scale => scale.name === scaleName);
      if (!found) throw new RetikzPlotError(`plot: ${options.channel} channel references unknown scale "${scaleName}"`);

      scaleOperation = found;
    } else {
      scaleOperation = { type: BuiltinPlotScale.Ordinal, name: `__${options.channel}_${field}` };
    }

    const rawValues = ctx.rows.map(row => readFieldPath(row, field));
    if (
      isBuiltinScaleOperation(scaleOperation) &&
      scaleOperation.type === BuiltinPlotScale.Ordinal &&
      scaleOperation.domain === undefined
    ) {
      const order = definition?.order;
      if (order !== undefined && order !== BuiltinCategoryOrderMode.Appearance) {
        scaleOperation = { ...scaleOperation, domain: ctx.resolveCategoryDomain(rawValues, order) };
      }
    }

    const resolution = ctx.resolveChannelScale(
      scaleOperation,
      rawValues,
      colorResolveContext(colorFieldType, ctx.resolveColorScheme, ctx.palette),
    );

    const fallback = options.fallback?.(mark);
    const diagnostics = ctx.diagnostics;
    return {
      resolver: row => {
        const raw = readFieldPath(row, field);
        const mapped = resolution.of(raw);
        if (mapped === undefined) {
          if (diagnostics !== undefined)
            reportChannelRowFailure(diagnostics, { channel: options.channel, field, row, raw });
          return fallback;
        }
        return mapped;
      },
      descriptor: {
        channel: options.channel,
        scaleType: resolution.scaleType,
        domain: resolution.domain,
        range: resolution.range,
        field,
        fieldType: colorFieldType,
        scaleName: scaleOperation.name,
        colorScale: resolution,
      },
    };
  },
});

/** 内置 paint 通道 definition 的按名称索引类型 */
type BuiltinPaintChannels = {
  /** 供 mark 消费的主颜色通道 */
  color: MarkChannelDefinition<IRPaintValue>;
  /** 供 mark 消费的填充通道 */
  fill: MarkChannelDefinition<IRPaintValue>;
  /** 供 mark 消费的描边通道 */
  stroke: MarkChannelDefinition<IRPaintValue>;
};

/** 创建内置 color、fill、stroke 绘制通道定义集合 */
export const createBuiltinPaintChannels = (): BuiltinPaintChannels => ({
  color: createColorChannelDefinition({
    channel: 'color',
    pick: mark => markChannelEncoding(mark, 'color'),
    property: mark => markProperty<IRPaintValue>(mark, 'color'),
    fallback: mark => authoredMarkProperty<IRPaintValue>(mark, 'color'),
  }),
  fill: createColorChannelDefinition({
    channel: 'fill',
    pick: mark => markChannelEncoding(mark, 'fill'),
    property: mark => markProperty<IRPaintValue>(mark, 'fill'),
    fallback: mark => authoredMarkProperty<IRPaintValue>(mark, 'fill'),
  }),
  stroke: createColorChannelDefinition({
    channel: 'stroke',
    pick: mark => markChannelEncoding(mark, 'stroke'),
    property: mark => markProperty<IRPaintValue>(mark, 'stroke'),
    fallback: mark => authoredMarkProperty<IRPaintValue>(mark, 'stroke'),
  }),
});
