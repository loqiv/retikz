import { defineComposite } from '@retikz/core';
import type {
  CompositeChildHandle,
  CompositeCoreProviderKey,
  CompositeDefinition,
  CoreDependencyProvider,
  CoreProviderContribution,
  LayoutChildHandle,
} from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { mergeDefinedProperties } from '@retikz/foundation';

import { RetikzStandardError, RetikzStandardErrorCode } from '../../_shared';
import { layoutSingleChild, composeSingleChild } from '../../_shared/child';
import { blockPresentationProviders, blockProviders, createBlock } from '../composite';
import { pickBlockSurface } from '../surface';
import type { CodeBlockDefinition } from './contract';
import type { IRCodeBlock } from './schema';

/** 将代码块组合期间抛出的异常统一包装为 `RetikzStandardError`（`AuthoringInvalid`） */
export const wrapCodeBlockComposeError = (
  namespace: string,
  type: string,
  nodeId: string | undefined,
  cause: unknown,
): RetikzStandardError =>
  new RetikzStandardError({
    code: RetikzStandardErrorCode.AuthoringInvalid,
    message: `Code block '${namespace}.${type}' composition failed.`,
    details: {
      capability: 'code-block-compose',
      key: `${namespace}.${type}`,
      nodeId,
    },
    cause,
  });

/** 将代码块定义包装为 Core 复合组件定义，解析作用域主题后用根 `block` 包裹组合结果；组合抛错时统一包装为 `AuthoringInvalid` 错误 */
export const createCodeBlockDefinition = <TSource extends IRCodeBlock>(
  definition: CodeBlockDefinition<TSource>,
): CompositeDefinition<TSource, CompositeChildHandle, LayoutChildHandle> =>
  defineComposite({
    namespace: definition.namespace,
    type: definition.type,
    schema: definition.schema,
    layout: layoutSingleChild,
    compose: composeSingleChild,
    prepare: (source: TSource, context) => {
      const theme = context.withScope({ theme: source.theme }).theme;
      try {
        const codeBlockTokens = {
          textColor: 'currentColor' as const,
          mutedTextColor: theme.colors.semantic.guide,
          accentColor: theme.colors.categorical[0],
          codeFontFamily: 'monospace',
          ...mergeDefinedProperties([definition.resolveTokens?.(theme)]),
        };
        const accentColor = codeBlockTokens.accentColor;
        const resolvedColor = source.color ?? (typeof accentColor === 'string' ? accentColor : undefined);
        const composed = definition.compose(source, { theme, codeBlockTokens });
        const children = 'children' in composed ? composed.children : composed;
        const slots = 'children' in composed ? composed.slots : undefined;
        return context.getOrCreateChild('code', () => {
          const block = createBlock({
            ...pickBlockSurface(source),
            ...(resolvedColor === undefined ? {} : { color: resolvedColor }),
            children: [...children],
          });
          return slots !== undefined && slots.length > 0 ? context.transferChild(block, slots) : block;
        });
      } catch (cause) {
        throw wrapCodeBlockComposeError(definition.namespace, definition.type, source.id, cause);
      }
    },
  });

/** 按定义对象实例缓存 provider 工厂函数，保证同一定义在多次创建贡献时保持相同的 provider 身份 */
const makers = new WeakMap<object, CoreDependencyProvider['makeDefinition']>();

/**
 * 为自定义代码块实体创建包含完整下层依赖的 Core 能力贡献
 * @description 返回的贡献中会一并声明该实体根组件以及其依赖的 Block 部件、表面、弹性布局、网格布局和路径裁剪提供者，
 * 供宿主装配管线按需注册并检测注册冲突
 * @template TSource 代码块定义接受的领域输入类型
 * @param definition 通过 `defineCodeBlock` 创建的代码块定义；重复传入同一对象实例可保持 provider 身份一致
 * @returns 可直接注册到 Core 编译器的能力贡献对象
 */
export const createCodeBlockProviderContribution = <TSource extends IRCodeBlock>(
  definition: CodeBlockDefinition<TSource>,
): CoreProviderContribution => {
  const key: CompositeCoreProviderKey = {
    capability: 'composite',
    namespace: definition.namespace,
    type: definition.type,
  };
  let makeDefinition = makers.get(definition);
  if (makeDefinition === undefined) {
    makeDefinition = () => createCodeBlockDefinition(definition);
    makers.set(definition, makeDefinition);
  }
  return {
    roots: [key],
    providers: [
      { key, dependencies: blockProviders.map(provider => provider.key), makeDefinition },
      ...blockProviders,
      ...blockPresentationProviders,
      pathClipProvider,
    ],
  };
};
