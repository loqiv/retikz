import type { JsonValue } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type {
  CompositeStructureContext,
  CompositeLayoutContext,
  CompositeOutputContext,
  CompositeLayout,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeOutput,
} from './layout';

/**
 * 关联结构声明、按需布局和正式输出的复合组件定义
 * @template TComposite 经 schema 解析后的复合组件 IR 类型
 * @template TStructure `prepare` 产出、供 `layout` 与 `compose` 共享的结构类型
 * @template TOutputInput `layout` 选中后传给 `compose` 的私有输出载荷类型
 * @template TNamespace 组件注册命名空间字面量
 * @template TType 组件注册类型名字面量
 * @template TArtifact 可选领域产物 JSON 类型，默认 `never` 表示无产物
 * @template TMemo 可选跨轮增量记忆对象类型，默认 `never` 表示无记忆
 */
export type CompositeDefinition<
  TComposite,
  TStructure,
  TOutputInput,
  TNamespace extends string = string,
  TType extends string = string,
  TArtifact extends JsonValue = never,
  TMemo extends object = never,
> = {
  /** 注册命名空间 */
  namespace: TNamespace;
  /** 命名空间内的组件类型名 */
  type: TType;
  /** 校验并解析复合组件 IR 输入的完整 Zod schema */
  schema: ZodType<TComposite> & ZodType<{ namespace: NoInfer<TNamespace>; type: NoInfer<TType> }>;
  /** 不依赖父级提案的结构声明回调，同一实例每轮仅执行一次 */
  prepare: (composite: TComposite, context: CompositeStructureContext, memo?: TMemo) => TStructure;
  /** 按父级请求增量求解尺寸贡献或局部布局 */
  layout: (
    structure: TStructure,
    request: CompositeLayoutRequest,
    context: CompositeLayoutContext,
  ) => CompositeLayoutResult<TOutputInput>;
  /** 仅在某份局部布局被最终选中提交时声明正式输出与产物 */
  compose: (
    structure: TStructure,
    selected: CompositeLayout<TOutputInput>,
    context: CompositeOutputContext,
    memo?: TMemo,
  ) => CompositeOutput<TArtifact, TMemo>;
} & ([TArtifact] extends [never] ? { artifactSchema?: never } : { artifactSchema: ZodType<TArtifact> });

type RegisteredDefinition<TArtifact extends JsonValue> = Omit<
  CompositeDefinition<never, never, never, string, string, TArtifact>,
  'schema' | 'prepare' | 'layout' | 'compose'
> & {
  schema: ZodType;
  prepare: (source: never, context: CompositeStructureContext, memo?: never) => unknown;
  layout: (
    structure: never,
    request: CompositeLayoutRequest,
    context: CompositeLayoutContext,
  ) => CompositeLayoutResult<unknown>;
  compose: (
    structure: never,
    layout: CompositeLayout<never>,
    context: CompositeOutputContext,
    memo?: never,
  ) => CompositeOutput<TArtifact, object>;
};

/** 注册表擦除私有阶段参数后的复合组件定义，仍区分是否声明产物 */
export type AnyCompositeDefinition = RegisteredDefinition<never> | RegisteredDefinition<JsonValue>;

/**
 * 声明并返回复合组件定义，约束注册键与 schema 且原样保留扩展字段
 * @template TNamespace 组件注册命名空间字面量
 * @template TType 组件注册类型名字面量
 * @template TComposite 经 schema 解析后的复合组件 IR 类型
 * @template TStructure `prepare` 产出的结构类型
 * @template TOutputInput `layout` 传给 `compose` 的私有输出载荷类型
 * @template TArtifact 可选领域产物 JSON 类型，默认 `never`
 * @template TMemo 可选跨轮增量记忆对象类型，默认 `never`
 * @template TDefinition 定义对象上附加的扩展字段类型
 * @param definition 复合组件的三阶段回调、注册键与 schema 配置
 * @returns 原样返回传入的复合组件定义对象
 */
export const defineComposite = <
  const TNamespace extends string,
  const TType extends string,
  TComposite,
  TStructure,
  TOutputInput,
  TArtifact extends JsonValue = never,
  TMemo extends object = never,
  const TDefinition extends object = object,
>(
  definition: CompositeDefinition<TComposite, TStructure, TOutputInput, TNamespace, TType, TArtifact, TMemo> &
    TDefinition,
): CompositeDefinition<TComposite, TStructure, TOutputInput, TNamespace, TType, TArtifact, TMemo> & TDefinition =>
  definition;
