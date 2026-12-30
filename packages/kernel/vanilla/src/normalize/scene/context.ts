import type { CompositeInputBinding, CoreProviderContribution } from '@retikz/core';

import type { AnyInputEmbed } from '../element';
import type { InputAuthoringSite } from './types';

/** 规范化单次遍历累积的 L3 收集状态 */
export type SceneNormalizeState = Readonly<{
  runtimeInputs: Array<CompositeInputBinding>;
  contributions: Array<CoreProviderContribution>;
  authoringSites: Array<InputAuthoringSite>;
}>;

/** 当前容器层不可变的局部路径上下文；子项下标由遍历循环显式传入，避免原地 push/pop */
export type SceneNormalizeContext = Readonly<{
  runtimePath: ReadonlyArray<string | number>;
  path: ReadonlyArray<string>;
  sourcePrefix: string;
  sourceSegments: ReadonlyArray<string | number>;
}>;

/** 创建单次场景或嵌入槽位规范化的收集状态 */
export const createSceneNormalizeState = (): SceneNormalizeState => ({
  runtimeInputs: [],
  contributions: [],
  authoringSites: [],
});

/** 仅在 embed 或 authoring 命中时将父层路径段与当前子项下标拼成源路径字符串 */
export const formatSourcePath = (context: SceneNormalizeContext, index: number): string => {
  let result = context.sourcePrefix;
  for (const segment of context.sourceSegments) {
    if (typeof segment === 'number') {
      result = result.length === 0 ? `children[${segment}]` : `${result}.children[${segment}]`;
    } else {
      result += segment;
    }
  }
  return result.length === 0 ? `children[${index}]` : `${result}.children[${index}]`;
};

/** 读取或为匿名 InputEmbed 确定仅运行时可见的稳定身份 */
export const inputEmbedIdentityOf = (input: AnyInputEmbed, sourcePath: string): string =>
  input.id ?? `__retikz-embed:${sourcePath}:${input.adapter.kind}`;

/** 同一嵌入的多个作者 slot 按调用顺序区分；首个 slot 保留正常单槽路径 */
export const embedSlotSourcePath = (sourcePath: string, slotIndex: number): string =>
  slotIndex === 0 ? `${sourcePath}.embed` : `${sourcePath}.embed.slots[${slotIndex}]`;
