import { pickDefined } from '@retikz/foundation';
import type { input as ZodInput } from 'zod';

import { BlockSurfaceSchema } from './surface-schema';

const SURFACE_KEYS = BlockSurfaceSchema.keyof().options;

/**
 * 从代码块实体输入中提取已定义的公共块外框字段（排除 `namespace`、`type` 与 `children`），用于生成包裹内容的根 `block`
 * @param source 代码块实体的输入对象
 * @returns 仅包含已定义公共外框属性的稀疏对象
 */
export const resolveBlockSurface = (source: ZodInput<typeof BlockSurfaceSchema>) => pickDefined(source, SURFACE_KEYS);
