import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

import { RetikzCoreError, RetikzCoreErrorCode } from '../error';
import type { IRPatternLineStyle, PathLineCap, PathLineJoin, StrokeDashPattern } from '../schemas';
import type { PathPrimitive, ScenePrimitive } from './scene';

/** Pattern definition 消费的已解析线条样式 */
export type CanonicalPatternLineStyle = Pick<
  PathPrimitive,
  'stroke' | 'strokeOpacity' | 'opacity' | 'shadow' | 'blendMode'
> & {
  /** motif 描边颜色 */
  color: string;
  /** motif 描边宽度 */
  strokeWidth?: number;
  /** 已解析的描边 dash pattern */
  dashPattern?: StrokeDashPattern;
  /** 描边 dash offset */
  dashOffset?: number;
  /** 描边端点线帽 */
  lineCap?: PathLineCap;
  /** 描边拐角连接 */
  lineJoin?: PathLineJoin;
};

/**
 * 填充图案生成图元时的运行时上下文
 * @template TParams 经 `paramsSchema` 解析校验后的图案专属参数对象类型
 * @description 提供基础尺寸、基础样式、已校验专属参数、局部线型解析函数与精度取整函数，供图案定义生成单元（tile）内的重复图元
 */
export type PatternEmitContext<TParams extends Record<string, unknown> = JsonObject> = Pick<
  PathPrimitive,
  'stroke' | 'fill' | 'fillRule' | 'opacity' | 'fillOpacity' | 'strokeOpacity' | 'shadow' | 'blendMode'
> & {
  /** 解析后的基础尺寸或间距（绘图坐标单位）；最终单元周期可由 `PatternEmitResult.tileSize` 覆盖 */
  size: number;
  /** 图案主色（CSS 颜色字符串，默认 `'currentColor'`） */
  color: string;
  /** 单元背景填充色（CSS 颜色字符串）；省略时背景透明 */
  background?: string;
  /**
   * 图案线条描边宽度
   * @description 仅当用户在 `pattern.strokeWidth` 显式指定时存在；省略时由各图案自行决定默认值
   */
  strokeWidth?: number;
  /** 已解析的描边虚线模式（已按显式值与 `dashed`/`dotted` 预设优先级合并） */
  dashPattern?: StrokeDashPattern;
  /** 描边虚线起始偏移 */
  dashOffset?: number;
  /** 描边端帽形状 */
  lineCap?: PathLineCap;
  /** 描边拐角连接形状 */
  lineJoin?: PathLineJoin;
  /** 经 `paramsSchema` 校验后的图案专属参数 */
  params: TParams;
  /** 相对当前基础线型解析局部线型覆盖（支持虚线简写优先级、相对色与嵌套绘制资源） */
  resolveLineStyle: (override: IRPatternLineStyle) => CanonicalPatternLineStyle;
  /** 与当前编译共享的精度取整函数 */
  round: (n: number) => number;
};

/**
 * 填充图案的扩展单元输出
 * @description 用于实际重复周期不同于 `context.size` 的图案（如多线周期）；编译器会校验并写入最终场景单元
 */
export type PatternEmitResult = {
  /** 最终重复单元周期（绘图坐标单位），必须为有限正数 */
  tileSize: number;
  /** 局部单元坐标系内的重复图元 */
  motif: Iterable<ScenePrimitive>;
};

/** 图案定义可返回默认周期的图元集合，或显式指定重复周期的 `PatternEmitResult` */
export type PatternEmitOutput = Iterable<ScenePrimitive> | PatternEmitResult;

/**
 * 可注册填充图案定义的作者侧输入形态
 * @template TParams 经 `paramsSchema` 解析校验后的图案专属参数对象类型
 */
export type InputPatternDefinition<TParams extends Record<string, unknown> = JsonObject> = {
  /** 图案名称，由 IR 图案填充的 `shape` 字段引用 */
  name: string;
  /**
   * `pattern.size` 省略时的默认尺寸（绘图坐标单位），必须为有限正数；最终周期可由 `emit` 结果改写
   * @default 8
   */
  defaultSize?: number;
  /**
   * 可选的图案专属参数 Schema
   * @description 声明后在 resolve 阶段经 `parseProviderPayload` 解析校验并透传至 `context.params`；省略时仅接受省略或空 `params` 对象
   */
  paramsSchema?: ZodType<TParams>;
  /** 生成局部单元坐标系内的重复图元 */
  emit: (context: PatternEmitContext<TParams>) => PatternEmitOutput;
};

/**
 * 供注册表统一存储的填充图案定义（参数类型擦除为 `JsonObject`）
 * @description 定义图案的默认单元尺寸、可选参数 Schema 与局部重复图元生成逻辑；定义本身不进入 IR
 */
export type PatternDefinition = InputPatternDefinition<JsonObject>;

/**
 * 校验默认尺寸并声明填充图案定义，保留定义时的参数类型检查
 * @template TParams 经 `paramsSchema` 解析校验后的图案专属参数对象类型
 * @param definition 填充图案名称、默认尺寸、可选参数 Schema 与绘制回调
 * @returns 原定义对象，类型转换为可存入注册表的 `PatternDefinition`
 * @throws 显式 `defaultSize` 不是有限正数时抛出 `RetikzCoreError`
 */
export const definePattern = <TParams extends Record<string, unknown> = JsonObject>(
  definition: InputPatternDefinition<TParams>,
): PatternDefinition => {
  if (
    definition.defaultSize !== undefined &&
    (!Number.isFinite(definition.defaultSize) || definition.defaultSize <= 0)
  ) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Contract,
      `Pattern '${definition.name}' defaultSize must be a finite number greater than 0.`,
    );
  }

  return definition as unknown as PatternDefinition;
};
