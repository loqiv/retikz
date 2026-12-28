import type { JsonObject, PropertyPath } from '@retikz/foundation';
import { strictObject } from 'zod';

import type { PatternDefinition } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { ProviderRegistry } from '../../providers';
import { requireProviderDefinition } from '../../providers';
import type { IRPaint, IRPaintValue, IRPatternLineStyle, IRPatternPaint } from '../../schemas';
import type { CanonicalTheme } from '../../shared';
import { parseProviderPayload } from '../provider';
import { resolveContextualColor } from '../style';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveColorToken, resolveStrokeToken } from '../theme-tokens';
import { resolvePatternBaseStyle, resolvePatternLineStyle } from './pattern';
import type { PaintResolution, PatternResolution } from './types';

const DEFAULT_PATTERN_SIZE = 8;

const DEFAULT_MOTIF_COLOR = 'currentColor';

const EMPTY_PATTERN_PARAMS_SCHEMA = strictObject({});

/** 解析图案与渐变填充所需的定义注册表、主题与尺寸舍入规则 */
type PaintResolveContext = Readonly<{
  /** 当前可用的图案定义注册表 */
  patternRegistry: ProviderRegistry<PatternDefinition>;
  /** 圆整尺寸，保持资源与 Scene 几何一致 */
  round: (value: number) => number;
  /** 当前绘制字段的 IR 路径，用于参数校验与相对色错误定位 */
  irPath?: PropertyPath;
  /** 当前场景生效的全局主题 */
  theme?: CanonicalTheme;
}>;

const effectiveThemeOf = (context: PaintResolveContext): CanonicalTheme => context.theme ?? DEFAULT_CANONICAL_THEME;

const materializeGradientSpec = (
  spec: Extract<IRPaint, { kind: 'linearGradient' | 'radialGradient' | 'conicGradient' }>,
  context: PaintResolveContext,
): Extract<IRPaint, { kind: 'linearGradient' | 'radialGradient' | 'conicGradient' }> => {
  const theme = effectiveThemeOf(context);
  const basePath = context.irPath ?? [];
  let nextStops: Array<(typeof spec.stops)[number]> | undefined;
  for (let index = 0; index < spec.stops.length; index += 1) {
    const stop = spec.stops[index];
    if (!stop.color.trimStart().startsWith('$')) {
      if (nextStops !== undefined) nextStops.push(stop);
      continue;
    }
    if (nextStops === undefined) nextStops = spec.stops.slice(0, index);
    nextStops.push({
      ...stop,
      color: resolveColorToken(stop.color, theme.tokens, [...basePath, 'stops', index, 'color']),
    });
  }
  return nextStops === undefined ? spec : { ...spec, stops: nextStops };
};

/** 查找图案定义，校验专属参数，确定尺寸并解析基础线型与所有 Token 引用 */
const resolvePattern = (
  spec: IRPatternPaint,
  context: PaintResolveContext,
  activePatternSet: Set<IRPatternPaint>,
): { spec: IRPatternPaint; pattern: PatternResolution } => {
  const theme = effectiveThemeOf(context);
  const basePath = context.irPath ?? [];
  const definition = requireProviderDefinition(context.patternRegistry, spec.shape);
  const rawSize = spec.size ?? definition.defaultSize ?? DEFAULT_PATTERN_SIZE;
  const params: JsonObject = parseProviderPayload({
    capability: 'pattern',
    providerName: spec.shape,
    irPath: [...basePath, 'params'],
    payloadName: 'params',
    schema: definition.paramsSchema ?? EMPTY_PATTERN_PARAMS_SCHEMA,
    value: spec.params ?? {},
  });

  const resolvedMotifColor =
    spec.color === undefined
      ? DEFAULT_MOTIF_COLOR
      : resolveColorToken(spec.color, theme.tokens, [...basePath, 'color']);
  const resolvedBackground =
    spec.background === undefined
      ? undefined
      : resolveColorToken(spec.background, theme.tokens, [...basePath, 'background']);
  const resolvedStrokeWidth =
    spec.strokeWidth === undefined
      ? undefined
      : resolveStrokeToken(spec.strokeWidth, theme.tokens.stroke, [...basePath, 'strokeWidth']);

  const materializedSpec: IRPatternPaint = {
    ...spec,
    ...(spec.color === undefined ? {} : { color: resolvedMotifColor }),
    ...(resolvedBackground === undefined ? {} : { background: resolvedBackground }),
    ...(resolvedStrokeWidth === undefined ? {} : { strokeWidth: resolvedStrokeWidth }),
  };

  const bindPaintWith =
    (ancestors: Set<IRPatternPaint>) =>
    (paint: IRPaintValue | undefined, color: string, channel: 'fill' | 'stroke' = 'stroke') => {
      if (paint === undefined) return undefined;
      const channelPath = [...basePath, channel];
      return resolvePaint(
        typeof paint === 'number' || typeof paint === 'string'
          ? resolveContextualColor(paint, {
              masterColor: color,
              theme,
              fieldPath: channelPath,
            })
          : paint,
        { ...context, irPath: channelPath },
        ancestors,
      );
    };

  const bindPaint = bindPaintWith(activePatternSet);
  const size = context.round(rawSize);
  if (!Number.isFinite(size) || size <= 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      !Number.isFinite(size)
        ? `Pattern '${spec.shape}' resolved to a non-finite number (${String(size)}) for size after rounding.`
        : `Pattern '${spec.shape}' resolved to an invalid size (${String(size)}) after rounding; it must be a finite number greater than 0.`,
    );
  }
  const style = resolvePatternBaseStyle(materializedSpec, DEFAULT_MOTIF_COLOR, bindPaint, theme.tokens, basePath);
  const ancestorSnapshot = new Set(activePatternSet);
  const resolveLineStyle = (override: IRPatternLineStyle) =>
    resolvePatternLineStyle(style, override, bindPaintWith(new Set(ancestorSnapshot)), theme.tokens, basePath);

  return {
    spec: materializedSpec,
    pattern: {
      definition,
      mode: theme.mode,
      size,
      params,
      fill: bindPaint(spec.fill, resolvedMotifColor, 'fill'),
      style,
      resolveLineStyle,
    },
  };
};

/** 颜色字符串解析其中的 Token 后返回；渐变与图案物化所有 Token 后包装为资源输入 */
export const resolvePaint = (
  paint: string | IRPaint | undefined,
  context: PaintResolveContext,
  ancestors?: Set<IRPatternPaint>,
): string | PaintResolution | undefined => {
  if (paint === undefined) return undefined;
  const theme = effectiveThemeOf(context);
  if (typeof paint === 'string') return resolveColorToken(paint, theme.tokens, context.irPath ?? []);

  if (paint.kind === 'image') return { kind: 'paint', spec: paint };
  if (paint.kind !== 'pattern') return { kind: 'paint', spec: materializeGradientSpec(paint, context) };

  const activePatternSet = ancestors ?? new Set<IRPatternPaint>();
  if (activePatternSet.has(paint))
    throw new RetikzCoreError(RetikzCoreErrorCode.Resolve, 'Cyclic pattern paint dependency');
  activePatternSet.add(paint);
  try {
    const resolved = resolvePattern(paint, context, activePatternSet);
    return { kind: 'paint', spec: resolved.spec, pattern: resolved.pattern };
  } finally {
    activePatternSet.delete(paint);
  }
};
