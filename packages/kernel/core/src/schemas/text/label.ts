import { strictObject } from 'zod';

import { ContextualColorSchema } from '../style/graphic';
import { OpacitySchema } from '../style/primitives';
import { FontSchema } from './font';
import { TextLayoutSchema } from './text';

/** 构建标签共用的视觉字段校验器，并允许调用方覆盖字段的英文契约描述 */
export const buildLabelVisualStyleShape = (descriptions: LabelVisualStyleDescriptionOverrides = {}) => ({
  ...TextLayoutSchema.shape,
  textColor: ContextualColorSchema.optional().describe(
    descriptions.textColor ?? 'Label text color override. Missing values inherit from host defaults.',
  ),
  opacity: OpacitySchema.optional().describe(descriptions.opacity ?? 'Multiplies the host opacity.'),
  font: FontSchema.optional().describe(
    descriptions.font ?? 'Label font overrides. Missing fields inherit from host defaults.',
  ),
});

/** 标签通用视觉样式配置 */
export const LabelVisualStyleSchema = strictObject(buildLabelVisualStyleShape()).describe(
  'Shared visual style fields for node labels and geometry labels.',
);

/** 允许调用方替换的标签字段说明 */
type LabelVisualStyleDescriptionOverrides = Partial<Record<'textColor' | 'opacity' | 'font', string>>;
