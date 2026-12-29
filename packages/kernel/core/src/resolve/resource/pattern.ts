import type { PropertyPath } from '@retikz/foundation';

import type { IRPaintValue, IRPatternLineStyle, IRPatternPaint } from '../../schemas';
import type { ResolvedThemeTokens } from '../../shared';
import { resolveGraphicOpacity, resolveDropShadow, resolveDashPattern } from '../style';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveColorToken, resolveStrokeToken } from '../theme-tokens';
import type { PatternLineResolution, InputPaintResolution } from './types';

type BindStroke = (
  paint: IRPaintValue | undefined,
  color: string,
  channel?: 'fill' | 'stroke',
) => InputPaintResolution | undefined;

const hasOwn = (value: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(value, key);

/** 提取图案顶层的线型覆盖，保留字段省略语义 */
const lineStyleInputOf = (spec: IRPatternPaint): IRPatternLineStyle => ({
  stroke: spec.stroke,
  opacity: resolveGraphicOpacity(spec.opacity).opacity,
  shadow: spec.shadow,
  blendMode: spec.blendMode,
  ...(spec.color === undefined ? {} : { color: spec.color }),
  ...(spec.strokeWidth === undefined ? {} : { strokeWidth: spec.strokeWidth }),
  ...(spec.dashed === undefined ? {} : { dashed: spec.dashed }),
  ...(spec.dotted === undefined ? {} : { dotted: spec.dotted }),
  ...(spec.dashPattern === undefined ? {} : { dashPattern: spec.dashPattern }),
  ...(spec.dashOffset === undefined ? {} : { dashOffset: spec.dashOffset }),
  ...(spec.lineCap === undefined ? {} : { lineCap: spec.lineCap }),
  ...(spec.lineJoin === undefined ? {} : { lineJoin: spec.lineJoin }),
});

/** 在基础线型上应用局部覆盖并物化其中的颜色、线宽与投影 Token */
export const resolvePatternLineStyle = (
  base: PatternLineResolution,
  override: IRPatternLineStyle,
  bindStroke: BindStroke,
  tokens: ResolvedThemeTokens = DEFAULT_CANONICAL_THEME.tokens,
  fieldPath: PropertyPath = ['pattern'],
): PatternLineResolution => {
  const resolved: PatternLineResolution = {
    ...base,
  };
  const nextColor =
    override.color === undefined ? base.color : resolveColorToken(override.color, tokens, [...fieldPath, 'color']);
  if (override.color !== undefined) resolved.color = nextColor;
  if (override.stroke !== undefined) resolved.stroke = bindStroke(override.stroke, nextColor);
  if (override.opacity !== undefined) resolved.opacity = override.opacity;
  if (override.shadow !== undefined) {
    resolved.shadow = resolveDropShadow(override.shadow, tokens, [...fieldPath, 'shadow']);
  }
  if (override.blendMode !== undefined) resolved.blendMode = override.blendMode;
  if (override.strokeWidth !== undefined) {
    resolved.strokeWidth = resolveStrokeToken(override.strokeWidth, tokens.stroke, [...fieldPath, 'strokeWidth']);
  }
  if (override.dashOffset !== undefined) resolved.dashOffset = override.dashOffset;
  if (override.lineCap !== undefined) resolved.lineCap = override.lineCap;
  if (override.lineJoin !== undefined) resolved.lineJoin = override.lineJoin;
  if (hasOwn(override, 'dashPattern') || hasOwn(override, 'dashed') || hasOwn(override, 'dotted')) {
    const dashPattern = resolveDashPattern(override.dashPattern, override.dashed, override.dotted);
    if (dashPattern === undefined) delete resolved.dashPattern;
    else resolved.dashPattern = dashPattern;
  }

  return resolved;
};

/** 解析图案顶层基础线型 */
export const resolvePatternBaseStyle = (
  spec: IRPatternPaint,
  defaultColor: string,
  bindStroke: BindStroke,
  tokens: ResolvedThemeTokens = DEFAULT_CANONICAL_THEME.tokens,
  fieldPath: PropertyPath = ['pattern'],
): PatternLineResolution =>
  resolvePatternLineStyle(
    { color: defaultColor, strokeOpacity: resolveGraphicOpacity(spec.opacity).strokeOpacity },
    lineStyleInputOf(spec),
    bindStroke,
    tokens,
    fieldPath,
  );
