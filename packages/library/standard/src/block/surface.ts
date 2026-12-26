import { pickDefined } from '@retikz/foundation';
import type { input as ZodInput } from 'zod';

import { BlockSchema } from './schema';

/** 代码实体共用的卡片外框配置 */
export const BlockSurfaceSchema = BlockSchema.omit({ namespace: true, type: true, children: true });

type BlockSurface = ZodInput<typeof BlockSurfaceSchema>;

const SURFACE_KEYS = Object.keys(BlockSurfaceSchema.shape) as Array<keyof BlockSurface>;

/** 从代码块实体输入中提取已定义的公共块外框字段（排除 `namespace`、`type` 与 `children`），用于生成包裹内容的根 `block` */
export const pickBlockSurface = (source: BlockSurface) => pickDefined(source, SURFACE_KEYS);
