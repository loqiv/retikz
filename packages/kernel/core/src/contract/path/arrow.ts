import type { JsonObject } from '@retikz/foundation';

import type { InputMarkDefinition } from './mark';

/**
 * 增加端点接触与截断几何的箭头定义作者侧输入形态
 * @template TParams 经 `paramsSchema` 解析校验后的箭头专属参数对象类型
 */
export type InputArrowDefinition<TParams extends Record<string, unknown> = JsonObject> = Omit<
  InputMarkDefinition<TParams>,
  'anchor'
> & {
  /** 局部几何沿箭头轴向的包络后缘，必须不晚于线接触点 */
  backX: number;
  /** 线接触点，决定路径截断与端点定位 */
  lineContactX: number;
  /**
   * 外轮廓补偿量；省略时空心定义使用已解析线宽的一半，实心定义使用 0
   * @default resolveArrowMark
   */
  outerInset?: number;
  /**
   * 尖端横坐标；省略时使用已解析的 baseSize，沿线放置时以尖端为锚点
   * @default resolveArrowMark
   */
  tipX?: number;
};

/** 供注册表统一存储的端点箭头定义（参数类型擦除为 `JsonObject`） */
export type ArrowDefinition = InputArrowDefinition<JsonObject>;

/**
 * 声明端点箭头定义，提供静态参数类型检查
 * @template TParams 经 `paramsSchema` 解析校验后的箭头专属参数对象类型
 * @param definition 箭头几何与绘制定义
 * @returns 原样返回箭头定义（擦除为可存入注册表的 `ArrowDefinition`）
 */
export const defineArrow = <TParams extends Record<string, unknown> = JsonObject>(
  definition: InputArrowDefinition<TParams>,
): ArrowDefinition => definition as unknown as ArrowDefinition;
