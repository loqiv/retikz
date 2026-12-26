import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { IRPosition, PathLineCap, PathLineJoin, StrokeDashPattern } from '../../schemas';
import type { PaintValue, PathPrimitive, ScenePrimitive } from '../scene';

/**
 * 标记图元生成上下文
 * @template TParams 经 `paramsSchema` 解析校验后的标记专属参数对象类型
 */
export type MarkEmitContext<TParams extends Record<string, unknown> = JsonObject> = Pick<
  PathPrimitive,
  'fillRule' | 'fillOpacity' | 'strokeOpacity' | 'shadow' | 'blendMode'
> & {
  /** 自定义形状参数（声明 `paramsSchema` 时已完成校验与默认值填充） */
  params: TParams;
  /** 已解析的描边 */
  stroke: PaintValue;
  /** 已解析的填充 */
  fill: PaintValue;
  /** 局部轮廓线宽 */
  strokeWidth: number;
  /** 虚线节奏 */
  dashPattern?: StrokeDashPattern;
  /** 虚线偏移 */
  dashOffset?: number;
  /** 描边端帽 */
  lineCap?: PathLineCap;
  /** 描边连接 */
  lineJoin?: PathLineJoin;
  /** 坐标取整函数 */
  round: (value: number) => number;
};

/**
 * 可注册标记形状定义的作者侧输入形态
 * @template TParams 经 `paramsSchema` 解析校验后的标记专属参数对象类型
 */
export type InputMarkDefinition<TParams extends Record<string, unknown> = JsonObject> = {
  /** 注册名称 */
  name: string;
  /**
   * 局部基准正方形边长
   * @default 10
   */
  baseSize?: number;
  /**
   * 局部放置锚点，省略时使用基准正方形中心
   * @default resolveMarkStyle
   */
  anchor?: IRPosition;
  /**
   * 是否通过描边表达空心轮廓
   * @default false
   */
  isHollow?: boolean;
  /**
   * 实例未指定长度时使用的默认长度
   * @default ARROW_MARKER_DEFAULT_SIZE
   */
  defaultLength?: number;
  /**
   * 实例未指定宽度时使用的默认宽度
   * @default ARROW_MARKER_DEFAULT_SIZE
   */
  defaultWidth?: number;
  /**
   * 可选的标记专属参数 Schema
   * @description 声明后在 resolve 阶段经 `parseProviderPayload` 解析校验并透传至 `context.params`；省略时直接透传原始 `params` 对象
   */
  paramsSchema?: ZodType<TParams>;
  /** 根据已解析的样式和参数生成局部基础图元 */
  emit: (context: MarkEmitContext<TParams>) => Iterable<ScenePrimitive>;
};

/** 供注册表统一存储的标记形状定义（参数类型擦除为 `JsonObject`） */
export type MarkDefinition = InputMarkDefinition<JsonObject>;

/**
 * 声明标记形状定义，提供静态参数类型检查
 * @template TParams 经 `paramsSchema` 解析校验后的标记专属参数对象类型
 * @param definition 标记几何与绘制定义
 * @returns 原样返回标记定义（擦除为可存入注册表的 `MarkDefinition`）
 */
export const defineMark = <TParams extends Record<string, unknown> = JsonObject>(
  definition: InputMarkDefinition<TParams>,
): MarkDefinition => definition as unknown as MarkDefinition;
