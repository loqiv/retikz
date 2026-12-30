import type { JsonValue } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type {
  AnyCompositeDefinition,
  CompositeStructureContext,
  CompositeLayoutContext,
  CompositeOutputContext,
  CompositeLayout,
  CompositeLayoutRequest,
  CompositeLayoutResult,
  CompositeOutput,
} from '../../contract';
import type { IRComposite } from '../../schemas';

/** 复合组件定义的查找结果 */
export type CompositeBinding =
  | {
      /** 注册表中未找到对应的组件定义 */
      kind: 'unregistered';
      /** 以 namespace.type 表示的诊断名称，不用于注册表索引 */
      key: string;
    }
  | {
      /** 已绑定的复合编译定义 */
      kind: 'compile';
      /** 以 namespace.type 表示的诊断名称，不用于注册表索引 */
      key: string;
      /** 组件定义的命名空间 */
      namespace: string;
      /** 组件定义的类型名称 */
      type: string;
      /** 待组件定义的 schema 解析的原始 IR */
      source: IRComposite;
      /** 组件定义声明的完整 IR schema */
      schema: ZodType;
      /** 同一定义声明的可选视觉覆写校验器 */
      defaultsSchema?: ZodType;
      /** 已擦除类型的结构声明回调 */
      prepare: (composite: unknown, context: CompositeStructureContext, memo?: object) => unknown;
      /** 已擦除类型的按需布局回调 */
      layout: (
        structure: unknown,
        request: CompositeLayoutRequest,
        context: CompositeLayoutContext,
      ) => CompositeLayoutResult<unknown>;
      /** 已擦除类型的正式输出回调 */
      compose: (
        structure: unknown,
        selected: CompositeLayout<unknown>,
        context: CompositeOutputContext,
        memo?: object,
      ) => CompositeOutput<JsonValue, object>;
      /** 用于校验组件附加产物的可选 schema */
      artifactSchema?: ZodType<JsonValue>;
    };

/** 已找到组件定义的绑定结果 */
export type RegisteredCompositeBinding = Exclude<CompositeBinding, { kind: 'unregistered' }>;

/** 已按组件定义的 schema 解析 IR 后的结果 */
export type CompositeResolution = RegisteredCompositeBinding & {
  /** 交给组件编译回调的已解析组件 IR */
  ir: unknown;
};

/** 按命名空间、类型名称两级索引的只读复合组件注册表 */
export type CompositeRegistry = ReadonlyMap<string, ReadonlyMap<string, AnyCompositeDefinition>>;
