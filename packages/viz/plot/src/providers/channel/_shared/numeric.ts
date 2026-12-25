import { BuiltinDataScale, FieldMeasurementType, isBuiltinContinuousDataScale, readFieldPath } from '@retikz/data';
import type { NumericRange } from '@retikz/math';
import { isFiniteNumber } from '@retikz/math';

import type { ChannelDefinitionResolveContext, ChannelResolution } from '../../../contract';
import { getChannelField, getChannelScale, isScaleOperationOf } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotChannel, IRPlotScaleOperation } from '../../../schemas';
import { reportChannelRowFailure } from './value-resolver';

/** 分布省略比例尺联合中的 `name` 字段，保留各具体比例尺分支的专有配置 */
export type DefaultChannelScale<TScale extends IRPlotScaleOperation = IRPlotScaleOperation> =
  TScale extends IRPlotScaleOperation ? Omit<TScale, 'name'> : never;

/** 数值属性通道的默认映射和输出约束 */
export type NumericChannelOptions = {
  /** 默认输出区间（无显式比例尺且未指定 `defaultScale` 时自动合成 `linear`；显式比例尺未声明 `range` 时也作为兜底范围） */
  range?: NumericRange;
  /** 未显式绑定命名比例尺时使用的默认比例尺配置；省略且提供 `range` 时默认使用 `linear` */
  defaultScale?: DefaultChannelScale;
  /** 内置连续映射的默认钳位策略 */
  clamp?: boolean;
  /** 是否对输出取整 */
  integer?: boolean;
  /** 目标通道附加的有限数值输出约束，同时用于校验静态 `range` 与逐行映射输出 */
  validateValue?: (value: number) => boolean;
  /** 目标通道附加的原始输入数值约束（在比例尺映射前拦截非法原始值，如负 `size`） */
  validateInput?: (raw: number) => boolean;
};

const NON_NEGATIVE_NUMERIC_CHANNELS = new Set([
  'size',
  'strokeWidth',
  'cornerRadius',
  'ribbon.width',
  'ribbon.endWidth',
]);

/** 通过共享比例尺映射注册表解析数值属性通道；非连续字段、未知比例尺或静态范围越界时抛出错误，逐行异常按诊断配置告警并返回 `undefined` */
export const resolveNumericChannel = (
  context: ChannelDefinitionResolveContext,
  channel: IRPlotChannel | undefined,
  channelName: string,
  options: NumericChannelOptions = {},
): ChannelResolution<number> | undefined => {
  if (channel === undefined) return undefined;

  const field = getChannelField(channel);
  const fieldType = context.model.find(item => item.name === field)?.type;
  const scaleName = getChannelScale(channel);
  if (scaleName === undefined && fieldType !== undefined && fieldType !== FieldMeasurementType.Continuous) {
    throw new RetikzPlotError(`${channelName} requires a continuous field`);
  }

  let operation: IRPlotScaleOperation | undefined;
  if (scaleName !== undefined) {
    operation = context.plot.scales.find(item => item.name === scaleName);
    if (operation === undefined) throw new RetikzPlotError(`${channelName} references unknown scale "${scaleName}"`);
  } else if (options.defaultScale !== undefined) {
    operation = {
      ...options.defaultScale,
      name: `__${channelName}_${field}`,
    };
  } else if (options.range !== undefined) {
    operation = {
      type: BuiltinDataScale.Linear,
      name: `__${channelName}_${field}`,
      range: [...options.range],
      clamp: options.clamp,
    };
  }

  if (
    operation !== undefined &&
    options.clamp !== undefined &&
    isScaleOperationOf(operation, isBuiltinContinuousDataScale)
  ) {
    operation = { ...operation, clamp: operation.clamp ?? options.clamp };
  }

  const mapping =
    operation === undefined
      ? undefined
      : context.resolveScaleMapping(operation, {
          values: context.rows.map(row => {
            const value = readFieldPath(row, field);
            return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null;
          }),
          fieldType,
          defaultRange: options.range === undefined ? [0, 1] : [...options.range],
        });

  const isOpacity = channelName.toLowerCase().includes('opacity');
  const isNonNegative = NON_NEGATIVE_NUMERIC_CHANNELS.has(channelName);
  const isValidNumericTargetValue = (value: unknown): value is number => {
    if (!isFiniteNumber(value)) return false;
    if (isOpacity && (value < 0 || value > 1)) return false;
    if (isNonNegative && value < 0) return false;
    if (options.validateValue !== undefined && !options.validateValue(value)) return false;
    return true;
  };
  const assertConfiguredRangeValue = (value: unknown): void => {
    if (value === undefined) return;
    if (!isFiniteNumber(value)) throw new RetikzPlotError(`${channelName} scale must produce finite numbers`);
    if (!isValidNumericTargetValue(value)) {
      throw new RetikzPlotError(`${channelName} scale produced an out-of-range value ${value}`);
    }
  };
  if (mapping !== undefined) for (const value of mapping.range) assertConfiguredRangeValue(value);

  const diagnostics = context.diagnostics;
  return {
    resolver: row => {
      const raw = readFieldPath(row, field);
      if (raw === undefined || raw === null) {
        if (diagnostics !== undefined) reportChannelRowFailure(diagnostics, { channel: channelName, field, row, raw });
        return undefined;
      }
      if (options.validateInput !== undefined && isFiniteNumber(raw) && !options.validateInput(raw)) {
        if (diagnostics !== undefined) reportChannelRowFailure(diagnostics, { channel: channelName, field, row, raw });
        return undefined;
      }
      if (mapping === undefined) {
        if (!isValidNumericTargetValue(raw)) {
          if (diagnostics !== undefined) {
            reportChannelRowFailure(diagnostics, { channel: channelName, field, row, raw });
          }
          return undefined;
        }
        return options.integer ? Math.trunc(raw) : raw;
      }
      if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') {
        if (diagnostics !== undefined) reportChannelRowFailure(diagnostics, { channel: channelName, field, row, raw });
        return undefined;
      }
      const mapped = mapping.map(raw);
      if (!isValidNumericTargetValue(mapped)) {
        if (diagnostics !== undefined) reportChannelRowFailure(diagnostics, { channel: channelName, field, row, raw });
        return undefined;
      }
      return options.integer ? Math.trunc(mapped) : mapped;
    },
    descriptor:
      mapping === undefined || operation === undefined
        ? undefined
        : {
            channel: channelName,
            scaleType: operation.type,
            scaleName: operation.name,
            domain: mapping.domain,
            range: mapping.range,
            field,
            fieldType,
            mapping,
          },
  };
};
