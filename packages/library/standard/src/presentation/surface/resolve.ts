import { resolveBoxSpacing } from '@retikz/core';
import type { BoundsInsets } from '@retikz/math';

import { SurfaceSchema } from './schema';
import type { IRSurface } from './schema';

const DEFAULT_PADDING = SurfaceSchema.shape.padding.parse(undefined);
const DEFAULT_OVERFLOW = SurfaceSchema.shape.overflow.parse(undefined);
const DEFAULT_CORNER_RADIUS = SurfaceSchema.shape.cornerRadius.parse(undefined);

/** 已展开四边内边距并补齐溢出策略与圆角半径默认值的承托面板配置 */
export type CanonicalSurface = Omit<IRSurface, 'padding' | 'overflow' | 'cornerRadius'> &
  Required<Pick<IRSurface, 'overflow' | 'cornerRadius'>> & {
    /** 已展开为上、右、下、左四边独立数值的内容内边距 */
    padding: BoundsInsets;
  };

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
