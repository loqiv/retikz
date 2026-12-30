import type { IRDataScalarValue } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { infer as ZodInfer, ZodType } from 'zod';

import type { DeepReadonly } from '../../shared';
import type { TableLegendDescriptorSchema } from './schema';

/** 解析视觉比例尺时可读取的表格样式默认调色板 */
export type CellVisualScaleResolveContext = Readonly<{
  /** 默认分类调色板 */
  categoricalColors?: ReadonlyArray<string>;
  /** 默认连续双色端点 */
  sequentialColors?: readonly [string, string];
}>;

/** 单个单元格视觉比例尺的运行时解析结果 */
export type CellVisualScaleResolution = Readonly<{
  /**
   * 将单元格原始标量值映射为颜色字符串
   * @param value 规范单元格的原始标量值
   * @returns 映射得到的 CSS 颜色；不在定义域内或无法映射时返回 `undefined`
   */
  of: (value: IRDataScalarValue) => string | undefined;
  /** 图例表现形式，连续色带或离散色块 */
  legendForm: 'ramp' | 'swatch';
  /** 与图例描述共享的已解析值域 */
  domain: ReadonlyArray<IRDataScalarValue>;
  /** 与图例描述共享的已解析颜色范围 */
  range: ReadonlyArray<string>;
  /** 阈值分段比例尺使用的严格递增边界值列表 */
  edges?: ReadonlyArray<number>;
}>;

/**
 * 单元格视觉比例尺的扩展定义契约
 * @template TParams 经 `paramsSchema` 校验后传入 `resolve` 的 JSON 参数类型，默认为 `JsonObject`
 */
export type CellVisualScaleDefinition<TParams extends JsonObject = JsonObject> = Readonly<{
  /** 视觉比例尺在注册表中的唯一名称 */
  name: string;
  /** 校验 JSON 参数的运行时 schema */
  paramsSchema: ZodType<TParams>;
  /**
   * 根据参数、命中单元格的原始值与样式调色板构建单次解析结果
   * @param params 经 `paramsSchema` 校验后的比例尺参数
   * @param values 当前视觉编码选中的单元格原始标量值列表
   * @param context 同次编译解析出的表格样式调色板上下文
   * @returns 解析成功时返回比例尺实例；输入不足以构建映射时返回 `undefined`
   */
  resolve: (
    params: TParams,
    values: ReadonlyArray<IRDataScalarValue>,
    context: CellVisualScaleResolveContext,
  ) => CellVisualScaleResolution | undefined;
}>;

/** 擦除参数泛型后的单元格视觉比例尺定义，供注册表统一持有 */
export type AnyCellVisualScaleDefinition = Omit<CellVisualScaleDefinition, 'paramsSchema' | 'resolve'> & {
  /** 供异构注册表统一校验的参数 schema */
  paramsSchema: ZodType;
  /**
   * 运行时比例尺解析函数，由注册表在 `paramsSchema` 校验后调用
   * @param params 经 `paramsSchema` 校验后的参数值
   * @param values 当前视觉编码选中的单元格原始标量值列表
   * @param context 同次编译解析出的表格样式调色板上下文
   * @returns 解析成功时返回比例尺实例；否则返回 `undefined`
   */
  resolve: (
    params: never,
    values: ReadonlyArray<IRDataScalarValue>,
    context: CellVisualScaleResolveContext,
  ) => CellVisualScaleResolution | undefined;
};

/** 表格视觉比例尺产出的领域图例描述 */
export type TableLegendDescriptor = DeepReadonly<ZodInfer<typeof TableLegendDescriptorSchema>>;
