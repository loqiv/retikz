import type { DataLineageOptions, DataValueSampleOptions } from '@retikz/data';

import type { PlotLineageOptions } from '../contract';
import { RetikzPlotError } from '../error';

/** 单次运行调用中已解析默认值的绘图溯源选项 */
export type CanonicalPlotLineageOptions = {
  /** 已补齐的数据层来源追踪开关 */
  data: DataLineageOptions;
  /** 是否记录作者指定的 mark id */
  markIdentity: boolean;
  /** 是否记录 mark 编码消费的字段与通道 */
  markEncoding: boolean;
  /** 是否记录根与 mark 局部变换的分段关系 */
  transformScopes: boolean;
  /** 是否记录尺度配置及通道绑定摘要 */
  scaleMappings: boolean;
  /** 是否记录坐标系与多视图、分面和轨道摘要 */
  viewContext: boolean;
  /** 是否记录数据目标的地址与最终锚点 */
  locatorAnchors: boolean;
  /** 禁用行值记录，或按字段白名单与行数限制采样 */
  rowValues: false | DataValueSampleOptions;
};

/** 校验 rowValues，避免默认记录整行 */
const resolvePlotRowValueOptions = (
  value: false | DataValueSampleOptions | undefined,
): false | DataValueSampleOptions => {
  if (value === undefined || value === false) return false;
  if (!Number.isInteger(value.maxRows) || value.maxRows < 1) {
    throw new RetikzPlotError('plot lineage: rowValues.maxRows must be a positive integer');
  }

  if (value.fields.length === 0) {
    throw new RetikzPlotError('plot lineage: rowValues.fields must be a non-empty field whitelist');
  }

  value.fields.forEach((field, index) => {
    if (field.length === 0) {
      throw new RetikzPlotError(`plot lineage: rowValues.fields[${index}] must be a non-empty string`);
    }
  });

  return value;
};

/** 解析 plot lineage 开关默认值 */
export const resolvePlotLineageOptions = (
  options: false | PlotLineageOptions | undefined,
): CanonicalPlotLineageOptions => {
  if (options === false) {
    return {
      data: { sourceIdentity: false, transformSteps: false },
      markIdentity: false,
      markEncoding: false,
      transformScopes: false,
      scaleMappings: false,
      viewContext: false,
      locatorAnchors: false,
      rowValues: false,
    };
  }

  const value = options ?? {};

  return {
    data: value.data ?? {},
    markIdentity: value.markIdentity ?? true,
    markEncoding: value.markEncoding ?? true,
    transformScopes: value.transformScopes ?? true,
    scaleMappings: value.scaleMappings ?? false,
    viewContext: value.viewContext ?? false,
    locatorAnchors: value.locatorAnchors ?? false,
    rowValues: resolvePlotRowValueOptions(value.rowValues),
  };
};
