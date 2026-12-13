import { BlockSchema } from './schema';

/** 内置与自定义代码实体共同继承的卡片外框，不含根身份和内容 */
export const BlockSurfaceSchema = BlockSchema.omit({ namespace: true, type: true, children: true });
