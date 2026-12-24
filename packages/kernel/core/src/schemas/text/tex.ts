import { strictObject, string, boolean } from 'zod';
import type { infer as ZodInfer } from 'zod';

/** 校验供公式转换能力消费的 LaTeX 源码与行内或块级度量模式 */
export const TexContentSchema = strictObject({
  tex: string().describe('LaTeX to glyph paths via injected lowerTex.'),
  displayMode: boolean().optional().describe('Display metrics; default inline.'),
});

/** 数学公式内容：LaTeX 源码与行内/块级排版模式；编译期经注入的 `lowerTex` 转换为字形路径 */
export type IRTexContent = ZodInfer<typeof TexContentSchema>;
