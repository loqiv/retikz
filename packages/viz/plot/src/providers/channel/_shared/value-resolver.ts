import { BlendMode, GraphicEffectsSchema } from '@retikz/core';
import type { DataRecord, FieldModel, FieldMeasurementType } from '@retikz/data';
import { isInvalidNormalizedField, readFieldPath } from '@retikz/data';
import { isFiniteNumber } from '@retikz/math';

import type { ChannelResolution, PlotWarningReporter } from '../../../contract';
import { channelField, channelScale, PlotWarningCode } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotChannel } from '../../../schemas';

/**
 * mark 样式值解析出的逐行 resolver 与字段元数据
 * @template T 逐行解析后交给 mark 的视觉值类型
 */
export type MarkValueResolution<T> = ChannelResolution<T> & {
  /** 绑定的数据字段名；常量值没有字段名 */
  field?: string;
  /** 绑定字段的解析类型；常量值或未知字段类型时省略 */
  fieldType?: FieldMeasurementType;
};

/**
 * 创建 mark 样式值 resolver 时的字段类型与常量处理策略
 * @template T 原始字段解析成功时返回的视觉值类型
 */
export type MarkValueResolverOptions<T> = {
  /** 用于错误信息的属性 / 通道名 */
  channelName: string;
  /** 字段变体允许的字段类型；省略表示不做类型限制 */
  expectedFieldType?: FieldMeasurementType;
  /** 把数据行中的原始字段值转换为属性值；返回 undefined 表示该行跳过该属性 */
  parse: (value: unknown) => T | undefined;
  /** 可选运行期诊断上报器 */
  diagnostics?: PlotWarningReporter;
};

/** 统一归类并上报单行通道值缺测或非法告警（未启用对应类型时零分配短路） */
export const reportChannelRowFailure = (
  diagnostics: PlotWarningReporter | undefined,
  {
    channel,
    field,
    labelIndex,
    row,
    raw,
  }: {
    channel: string;
    field?: string;
    labelIndex?: number;
    row: DataRecord;
    raw: unknown;
  },
): void => {
  if (diagnostics === undefined) return;
  const isMissing =
    (raw === undefined || raw === null) && !(field !== undefined && isInvalidNormalizedField(row, field));
  const code = isMissing ? PlotWarningCode.MissingChannelValue : PlotWarningCode.InvalidChannelValue;
  if (!diagnostics.isEnabled(code)) return;
  diagnostics.report({
    code,
    channel,
    ...(labelIndex === undefined ? {} : { labelIndex }),
    ...(field === undefined ? {} : { field }),
    row,
    message: isMissing
      ? `Channel "${channel}" has missing value${field === undefined ? '' : ` from field "${field}"`}`
      : `Channel "${channel}" has invalid value${field === undefined ? '' : ` from field "${field}"`}`,
  });
};

/** `opacity` 通道连续映射的默认最小不透明度，避免最小值完全透明 */
export const OPACITY_MIN = 0.2;

/** `strokeWidth` 通道连续映射的默认最小描边宽度（用户坐标单位） */
export const STROKE_WIDTH_MIN = 0.5;

/** 数值描边宽度通道的默认最大输出值 */
export const STROKE_WIDTH_MAX = 4;

/** 节点和路径通道按输入字符串查找受支持的混合模式 */
export const blendModeValues: ReadonlyMap<string, BlendMode> = new Map(
  Object.values(BlendMode).map(mode => [mode, mode]),
);

/** 复用 Core 的预设和自定义阴影校验 */
export const shadowValue = (value: unknown) => {
  const result = GraphicEffectsSchema.shape.shadow.safeParse(value);
  return result.success ? result.data : undefined;
};

/**
 * 将图元视觉通道的字段编码解析为逐行属性值函数，供内置图元与通道定义复用
 * @template T 字段解析器产出的视觉值类型
 * @param encoding 字段编码；省略时不产生解析结果
 * @param model 当前数据的完整字段模型
 * @param options 字段类型限制与值解析策略
 * @returns 逐行解析器与字段元数据；未绑定时返回 `undefined`
 * @throws {RetikzPlotError} 当编码绑定了比例尺，或已知字段类型与 `expectedFieldType` 不一致时抛出
 */
export const createMarkValueResolver = <T>(
  encoding: IRPlotChannel | undefined,
  model: FieldModel,
  options: MarkValueResolverOptions<T>,
): MarkValueResolution<T> | undefined => {
  if (encoding === undefined) return undefined;
  if (channelScale(encoding) !== undefined)
    throw new RetikzPlotError(`${options.channelName} does not support scale mapping`);
  const field = channelField(encoding);
  const fieldType = model.find(definition => definition.name === field)?.type;
  if (options.expectedFieldType !== undefined && fieldType !== undefined && fieldType !== options.expectedFieldType) {
    throw new RetikzPlotError(
      `plot: ${options.channelName} channel field "${field}" is ${fieldType}; ${options.channelName} requires a ${options.expectedFieldType} field`,
    );
  }

  return {
    field,
    fieldType,
    resolver: row => {
      const raw = readFieldPath(row, field);
      const parsed = options.parse(raw);
      if (parsed === undefined && options.diagnostics !== undefined) {
        reportChannelRowFailure(options.diagnostics, {
          channel: options.channelName,
          field,
          row,
          raw,
        });
      }
      return parsed;
    },
  };
};

/** 将布尔值或布尔字符串分类值还原为绘图布尔属性，无法识别时返回 undefined */
export const booleanChannelValue = (value: unknown): boolean | undefined => {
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

/** 仅接受非空、各项有限且非负的虚线序列 */
export const dashPatternValue = (value: unknown): Array<number> | undefined =>
  Array.isArray(value) && value.length > 0 && value.every(item => isFiniteNumber(item) && item >= 0)
    ? value
    : undefined;
