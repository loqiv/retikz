import type { output, input } from 'zod';

import type { CollectionIndexStyleSchema } from './schema';
import { CollectionIndexOptionsSchema } from './schema';

const DEFAULT_INDEX = CollectionIndexOptionsSchema.options[0].parse({});

/** 规范化后的集合索引配置，已补齐位置与起始编号默认值；为 `false` 时表示关闭索引显示 */
export type CanonicalCollectionIndex = false | output<typeof CollectionIndexOptionsSchema>;

/** 合并集合索引输入与基础文字样式并补齐默认值；`undefined`/`false` 返回 `false`，自身 `style` 优先于继承样式且 `font` 浅合并 */
export const resolveCollectionIndex = (
  index: boolean | input<typeof CollectionIndexOptionsSchema> | undefined,
  style: Pick<input<typeof CollectionIndexStyleSchema>, 'textColor' | 'font'> | undefined,
): CanonicalCollectionIndex => {
  if (index === undefined || index === false) return false;

  const options = index === true ? {} : index;
  return {
    position: options.position ?? DEFAULT_INDEX.position,
    ...(options.labels === undefined ? { start: options.start ?? DEFAULT_INDEX.start } : { labels: options.labels }),
    style: {
      ...(style?.textColor === undefined ? {} : { textColor: style.textColor }),
      ...options.style,
      ...(style?.font === undefined && options.style?.font === undefined
        ? {}
        : { font: { ...style?.font, ...options.style?.font } }),
    },
  };
};
