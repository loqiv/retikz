import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

/**
 * 流带宽度函数在单次中心线采样时收到的上下文
 * @template TParams 宽度函数参数的 JSON 对象类型，默认为 `JsonObject`
 */
export type RibbonWidthProfileContext<TParams extends JsonObject = JsonObject> = {
  /** 当前采样点沿中心线弧长的归一化位置，取值范围为 `[0, 1]` */
  offset: number;
  /** 中心线的近似总弧长，单位为用户坐标单位（user units） */
  length: number;
  /** 经 `paramsSchema` 解析后的宽度函数参数；若未提供 `paramsSchema` 则为通过 JSON 对象校验的原始参数，省略 `width.params` 时按空对象 `{}` 解析 */
  params: TParams;
};

/**
 * 声明自定义流带宽度函数时的输入契约
 * @description 当泛型参数 `TParams` 指定为比 `JsonObject` 更具体的参数结构时，必须提供对应的 `paramsSchema`
 * @template TParams 宽度函数参数的 JSON 对象类型，用于关联 `paramsSchema` 与 `widthAt`，默认为 `JsonObject`
 */
export type InputRibbonWidthProfileDefinition<TParams extends JsonObject = JsonObject> = {
  /** 非空且非纯空白的宽度函数注册名称，供路径宽度的 `{ kind: 'profile', name }` 引用 */
  name: string;
  /** 在采样前校验并解析 `width.params` 的参数 schema；省略时仅校验参数为合法 JSON 对象 */
  paramsSchema?: ZodType<TParams>;
  /** 计算指定采样点处的完整流带宽度（user units），返回值必须为有限非负数；编译过程中会按采样点多次调用 */
  widthAt: (context: RibbonWidthProfileContext<TParams>) => number;
} & (JsonObject extends TParams ? unknown : { paramsSchema: ZodType<TParams> });

/** 注册表与编译期统一持有的流带宽度函数定义（参数类型收拢为 `JsonObject`） */
export type RibbonWidthProfileDefinition = {
  /** 非空且非纯空白的宽度函数注册名称，供路径宽度的 `{ kind: 'profile', name }` 引用 */
  name: string;
  /** 在采样前校验并解析 `width.params` 的参数 schema；省略时仅校验参数为合法 JSON 对象 */
  paramsSchema?: ZodType<JsonObject>;
  /** 计算指定采样点处的完整流带宽度（user units），返回值必须为有限非负数；编译过程中会按采样点多次调用 */
  widthAt: (context: RibbonWidthProfileContext<JsonObject>) => number;
};

/**
 * 声明可注册的流带宽度函数定义
 * @description 在编写定义时通过泛型约束 `paramsSchema` 与 `widthAt` 的参数类型一致，并将结果统一为通用的 `RibbonWidthProfileDefinition` 以便装入宽度函数注册表
 * @template TParams 宽度函数参数的 JSON 对象类型，用于关联可选 `paramsSchema` 的解析结果与 `widthAt` 回调收到的 `params`，默认为 `JsonObject`
 * @param definition 包含宽度函数注册名、可选参数校验 schema 与宽度采样回调的定义对象
 * @returns 原样返回传入的定义对象（参数类型收拢为 `JsonObject`）
 */
export const defineRibbonWidthProfile = <TParams extends JsonObject = JsonObject>(
  definition: InputRibbonWidthProfileDefinition<TParams>,
): RibbonWidthProfileDefinition => definition as unknown as RibbonWidthProfileDefinition;
