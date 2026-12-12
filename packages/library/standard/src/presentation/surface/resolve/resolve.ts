import { resolveBoxSpacing } from '@retikz/core';

import { SurfaceSchema } from '../schema';
import type { IRSurface } from '../schema';
import type { CanonicalSurface } from './types';

const DEFAULT_PADDING = SurfaceSchema.shape.padding.parse(undefined);

const DEFAULT_OVERFLOW = SurfaceSchema.shape.overflow.parse(undefined);
const DEFAULT_CORNER_RADIUS = SurfaceSchema.shape.cornerRadius.parse(undefined);

/**
 * 补齐承托面板的默认盒模型属性，并将内边距简写展开为四边数值对象
 * @param source 原始承托面板 IR 配置
 * @returns 已展开四边内边距并确定溢出行为与圆角半径的规范化配置
 */
export const resolveSurface = (source: IRSurface): CanonicalSurface => ({
  ...source,
  padding: resolveBoxSpacing(source.padding ?? DEFAULT_PADDING, 0),
  overflow: source.overflow ?? DEFAULT_OVERFLOW,
  cornerRadius: source.cornerRadius ?? DEFAULT_CORNER_RADIUS,
});
