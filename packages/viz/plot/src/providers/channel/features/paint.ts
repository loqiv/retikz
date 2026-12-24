import type { IRPaintValue } from '@retikz/core';
import {
  BuiltinCategoryOrderMode,
  BuiltinDataScale,
  coerceTimestamp,
  FieldMeasurementType,
  readFieldPath,
} from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type {
  AnyChannelDefinition,
  ChannelDefinition,
  ChannelDelivery,
  ChannelOutputSpace,
  ChannelPaletteContext,
  ChannelScaleResolveContext,
} from '../../../contract';
import { channelField, channelScale, defineChannel, isBuiltinScaleOperation } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotScaleOperation } from '../../../schemas';
import { reportChannelRowFailure } from '../_shared';

/** 颜色类通道定义的配置选项 */
export type ColorChannelDefinitionOptions = {
  /** 创建的颜色类通道名称 */
  channel: string;
  /** 可选输出空间声明；省略时默认为 `{ outputKind: 'color' }` */
  output?: ChannelOutputSpace;
  /** 图例呈现形式；无图例时省略 */
  legend?: ChannelDefinition<IRPaintValue>['legend'];
  /** 可选 Core IR 宿主投递器；省略表示纯语义颜色通道 */
  deliver?: ChannelDelivery<IRPaintValue>;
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
 * 创建颜色类视觉通道定义（如 `color`、`fill`、`stroke`）
 * @description 仅解析字段编码，通过通道比例尺取色（连续或时间字段须显式引用颜色比例尺），不接管静态 `properties`
 * @param options 通道名称及可选的输出空间、图例形态与宿主投递配置
 * @returns 使用颜色比例尺解析字段的视觉通道定义
 */
export const createColorChannelDefinition = (options: ColorChannelDefinitionOptions): ChannelDefinition<IRPaintValue> =>
  defineChannel<IRPaintValue>({
    channel: options.channel,
    output: options.output ?? { outputKind: 'color' },
    ...(options.legend === undefined ? {} : { legend: options.legend }),
    ...(options.deliver === undefined ? {} : { deliver: options.deliver }),
    resolve: (ctx, binding) => {
      const field = channelField(binding);
      const scaleName = channelScale(binding);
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
        if (!found)
          throw new RetikzPlotError(`plot: ${options.channel} channel references unknown scale "${scaleName}"`);

        scaleOperation = found;
      } else {
        scaleOperation = { type: BuiltinDataScale.Ordinal, name: `__${options.channel}_${field}` };
      }

      const rawValues = ctx.rows.map(row => readFieldPath(row, field));
      if (
        isBuiltinScaleOperation(scaleOperation) &&
        scaleOperation.type === BuiltinDataScale.Ordinal &&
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

      const diagnostics = ctx.diagnostics;
      return {
        resolver: row => {
          const raw = readFieldPath(row, field);
          const mapped = resolution.of(raw);
          if (mapped === undefined && diagnostics !== undefined) {
            reportChannelRowFailure(diagnostics, { channel: options.channel, field, row, raw });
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

/** 内置 paint 通道定义集合（纯语义通道，由图元按自身着色语义从 `values` 消费） */
export const PAINT_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  createColorChannelDefinition({ channel: 'color' }),
  createColorChannelDefinition({ channel: 'fill' }),
  createColorChannelDefinition({ channel: 'stroke' }),
];
