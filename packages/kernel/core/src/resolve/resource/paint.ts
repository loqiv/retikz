import type { JsonObject, PropertyPath } from '@retikz/foundation';
import { strictObject } from 'zod';

import type { PatternDefinition } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { ProviderRegistry } from '../../providers';
import { requireProviderDefinition } from '../../providers';
import type { IRPaint, IRPaintValue, IRPatternLineStyle, IRPatternPaint } from '../../schemas';
import { ThemeMode } from '../../shared';
import { parseProviderPayload } from '../provider';
import { resolveContextualColor } from '../style';
import { resolvePatternBaseStyle, resolvePatternLineStyle } from './pattern';
import type { PaintResolution, PatternResolution } from './types';

const DEFAULT_PATTERN_SIZE = 8;

const DEFAULT_MOTIF_COLOR = 'currentColor';

const EMPTY_PATTERN_PARAMS_SCHEMA = strictObject({});

/** 解析图案填充所需的定义注册表与尺寸舍入规则 */
type PaintResolveContext = Readonly<{
  /** 当前可用的图案定义注册表 */
  patternRegistry: ProviderRegistry<PatternDefinition>;
  /** 圆整尺寸，保持资源与 Scene 几何一致 */
  round: (value: number) => number;
  /** 当前绘制字段的 IR 路径，用于参数校验与相对色错误定位 */
  irPath?: PropertyPath;
  mode?: ThemeMode;
}>;

/** 查找图案定义，校验专属参数，确定尺寸并解析基础线型 */
const resolvePattern = (
  spec: Extract<IRPaint, { kind: 'pattern' }>,
  context: PaintResolveContext,
  activePatternSet: Set<IRPatternPaint>,
): PatternResolution => {
  const definition = requireProviderDefinition(context.patternRegistry, spec.shape);
  const rawSize = spec.size ?? definition.defaultSize ?? DEFAULT_PATTERN_SIZE;
  const params: JsonObject = parseProviderPayload({
    capability: 'pattern',
    providerName: spec.shape,
    irPath: [...(context.irPath ?? []), 'params'],
    payloadName: 'params',
    schema: definition.paramsSchema ?? EMPTY_PATTERN_PARAMS_SCHEMA,
    value: spec.params ?? {},
  });

  const bindPaintWith = (ancestors: Set<IRPatternPaint>) => (paint: IRPaintValue | undefined, color: string) =>
    resolvePaint(
      typeof paint === 'number'
        ? resolveContextualColor(paint, {
            masterColor: color,
            mode: context.mode ?? ThemeMode.Light,
            fieldPath: context.irPath ?? [],
          })
        : paint,
      context,
      ancestors,
    );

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
  const style = resolvePatternBaseStyle(spec, DEFAULT_MOTIF_COLOR, bindPaint);
  const ancestorSnapshot = new Set(activePatternSet);
  const resolveLineStyle = (override: IRPatternLineStyle) =>
    resolvePatternLineStyle(style, override, bindPaintWith(new Set(ancestorSnapshot)));

  return {
    definition,
    mode: context.mode ?? ThemeMode.Light,
    size,
    params,
    fill: bindPaint(spec.fill, spec.color ?? DEFAULT_MOTIF_COLOR),
    style,
    resolveLineStyle,
  };
};

/** 颜色字符串和 undefined 原样返回；绘制配置包装为资源输入，图案另行绑定定义与线型 */
export const resolvePaint = (
  paint: string | IRPaint | undefined,
  context: PaintResolveContext,
  ancestors?: Set<IRPatternPaint>,
): string | PaintResolution | undefined => {
  if (paint === undefined || typeof paint === 'string') return paint;

  if (paint.kind !== 'pattern') return { kind: 'paint', spec: paint };
  const activePatternSet = ancestors ?? new Set<IRPatternPaint>();
  if (activePatternSet.has(paint))
    throw new RetikzCoreError(RetikzCoreErrorCode.Resolve, 'Cyclic pattern paint dependency');
  activePatternSet.add(paint);
  try {
    return { kind: 'paint', spec: paint, pattern: resolvePattern(paint, context, activePatternSet) };
  } finally {
    activePatternSet.delete(paint);
  }
};
