import type { IRShapeValue } from '@retikz/core';
import { BuiltinDataScale, FieldMeasurementType, inferFieldType } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type { AnyChannelDefinition, ChannelBindingContext, ChannelResolution } from '../../contract';
import { defineChannel } from '../../contract';
import { RetikzPlotError } from '../../error';
import { LegendForm } from '../../shared';

/** size 通道自动半径映射的默认最大值 */
export const SIZE_MAX_RADIUS = 20;

/** size 通道最小半径（px，user units；对齐散点默认直径 10 量级）；core 换算细节，不外泄 IR */
const SIZE_MIN_RADIUS = 2;

const SIZE_RANGE = [SIZE_MIN_RADIUS, SIZE_MAX_RADIUS] as const;

const isNonNegative = (value: number): boolean => value >= 0;

const parseBooleanChannelValue = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value;
  switch (value) {
    case 'true':
      return true;
    case 'false':
      return false;
    default:
      return undefined;
  }
};

/** 绑定 `size` 通道为逐行半径；未指定比例尺时要求非负连续字段并按 `sqrt` 映射到 `[SIZE_MIN_RADIUS, SIZE_MAX_RADIUS]`，全为 0 时回落到 `SIZE_MIN_RADIUS` */
const bindSizeChannel = (ctx: ChannelBindingContext): ChannelResolution<number> => {
  if (ctx.scale !== undefined) {
    return ctx.mapping.numeric({ range: SIZE_RANGE, legendForm: LegendForm.Size, validateValue: isNonNegative });
  }
  const nonNegative = ctx.dataView.rows
    .map(ctx.read)
    .filter((value): value is number => isFiniteNumber(value) && value >= 0);
  const maximum = nonNegative.reduce((max, value) => Math.max(max, value), 0);
  const fieldType = ctx.field.type ?? (nonNegative.length > 0 ? FieldMeasurementType.Continuous : undefined);
  const effective =
    fieldType === undefined &&
    ctx.dataView.rows.some(row => {
      const value = ctx.read(row);
      return typeof value === 'number' ? isFiniteNumber(value) : value != null;
    })
      ? inferFieldType(ctx.dataView.rows, ctx.field.name)
      : fieldType;
  if (effective !== undefined && effective !== FieldMeasurementType.Continuous) {
    throw new RetikzPlotError('size requires a continuous field');
  }
  const result = ctx.mapping.numeric({
    defaultScale: {
      type: BuiltinDataScale.Sqrt,
      domain: [0, maximum],
      range: [SIZE_MIN_RADIUS, maximum === 0 ? SIZE_MIN_RADIUS : SIZE_MAX_RADIUS],
    },
    legendForm: LegendForm.Size,
    validateInput: raw => raw >= 0,
    validateValue: isNonNegative,
  });
  if (result.descriptor !== undefined) result.descriptor.fieldType = effective;
  return result;
};

/** 仅面向节点图元的内置视觉通道（`dashed`、`size`、`shape`） */
export const POINT_CHANNELS: ReadonlyArray<AnyChannelDefinition> = [
  defineChannel<boolean>({
    channel: 'dashed',
    bind: ctx => ctx.mapping.direct({ parse: parseBooleanChannelValue }),
  }),
  defineChannel<number>({
    channel: 'size',
    bind: bindSizeChannel,
  }),
  defineChannel<IRShapeValue>({
    channel: 'shape',
    bind: ctx => ctx.mapping.shape(),
  }),
];
