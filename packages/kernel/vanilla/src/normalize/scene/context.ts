import type { CompositeInputBinding, CoreProviderContribution } from '@retikz/core';

import type { AnyInputEmbed } from '../element';
import type { InputAuthoringSite } from './types';

/** 规范化过程共享的上下文；路径栈原地推进，只在 embed 或 authoring 命中时格式化 */
export type SceneNormalizeContext = {
  runtimePath: Array<string | number>;
  runtimeInputs: Array<CompositeInputBinding>;
  path: Array<string>;
  contributions: Array<CoreProviderContribution>;
  sourcePrefix: string;
  sourceSegments: Array<string | number>;
  authoringSites: Array<InputAuthoringSite>;
};

/** 仅在 embed 或 authoring 需要路径时将当前栈段拼成源路径字符串 */
export const formatSourcePath = (context: SceneNormalizeContext): string => {
  let result = context.sourcePrefix;
  for (const segment of context.sourceSegments) {
    if (typeof segment === 'number') {
      result = result.length === 0 ? `children[${segment}]` : `${result}.children[${segment}]`;
    } else {
      result += segment;
    }
  }
  return result;
};

/** 读取或为匿名 InputEmbed 确定仅运行时可见的稳定身份 */
export const inputEmbedIdentityOf = (input: AnyInputEmbed, sourcePath: string): string =>
  input.id ?? `__retikz-embed:${sourcePath}:${input.adapter.kind}`;

/** 同一嵌入的多个作者 slot 按调用顺序区分；首个 slot 保留正常单槽路径 */
export const embedSlotSourcePath = (sourcePath: string, slotIndex: number): string =>
  slotIndex === 0 ? `${sourcePath}.embed` : `${sourcePath}.embed.slots[${slotIndex}]`;
