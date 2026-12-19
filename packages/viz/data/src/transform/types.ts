import type { infer as ZodInfer } from 'zod';

import type { DataExecutionSchema, DataTransformDeclarationSchema, DataTransformSchema } from './schema';

/** 数据变换操作声明 IR，包含内置变换与自定义注册变换 */
export type IRDataTransform = ZodInfer<typeof DataTransformSchema>;

/** 数据变换执行策略配置 IR */
export type IRDataExecution = ZodInfer<typeof DataExecutionSchema>;

/** 带可选执行策略的数据变换声明 IR */
export type IRDataTransformDeclaration = ZodInfer<typeof DataTransformDeclarationSchema>;
