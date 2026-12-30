import type { JsonObject, PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme, MarkDefinition } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRPosition } from '../../schemas';
import { ARROW_MARKER_DEFAULT_SIZE, ARROW_MARKER_HOLLOW_DEFAULT_LINE_WIDTH } from '../../schemas';
import { parseProviderPayload } from '../provider';
import { resolvePaint } from '../resource';
import { resolveDropShadow, resolveGraphicOpacity } from '../style';
import { resolveStrokeToken } from '../theme-tokens';
import type { CanonicalPathMark, PathResolveContext, MarkColorSource } from './types';

/** 解析标记样式时的可选诊断归属上下文 */
type MarkStyleResolveOptions = Readonly<{
  /** 所属能力名（`mark` 或 `arrow`），用于 `paramsSchema` 报错诊断 */
  capability?: 'mark' | 'arrow';
  /** 当前标记或端点箭头在场景 IR 中的路径，用于拼接 `params` 报错路径 */
  irPath?: PropertyPath;
}>;

/** 解析标记样式所需的最小只读环境（避免将无关注册表或诊断回调带入图案闭包） */
type MarkStyleResolveContext = Pick<PathResolveContext, 'patternRegistry' | 'round' | 'irPath'> &
  Readonly<{ theme: CanonicalTheme }>;

/** 解析箭头与沿线标记共用的外观、有效尺寸、参数校验和锚点；空心定义默认不填充 */
export const resolveMarkStyle = (
  source: MarkColorSource,
  definition: MarkDefinition,
  context: MarkStyleResolveContext,
  options?: MarkStyleResolveOptions,
): CanonicalPathMark => {
  const { theme } = context;
  const fieldPath = options?.irPath ?? context.irPath ?? [];
  const rawParams = source.params ?? {};
  const params: JsonObject =
    definition.paramsSchema === undefined
      ? rawParams
      : parseProviderPayload({
          capability: options?.capability ?? 'mark',
          providerName: definition.name,
          irPath: [...fieldPath, 'params'],
          payloadName: 'params',
          schema: definition.paramsSchema,
          value: rawParams,
        });
  const resolvedStrokeWidth =
    source.strokeWidth === undefined
      ? definition.isHollow
        ? ARROW_MARKER_HOLLOW_DEFAULT_LINE_WIDTH
        : 1
      : resolveStrokeToken(source.strokeWidth, theme.tokens.stroke, [...fieldPath, 'strokeWidth']);
  const paintEnv = { patternRegistry: context.patternRegistry, round: context.round, theme };
  const mark = {
    params,
    shape: definition.name,
    scale: source.scale ?? 1,
    length: source.length ?? definition.defaultLength ?? ARROW_MARKER_DEFAULT_SIZE,
    width: source.width ?? definition.defaultWidth ?? ARROW_MARKER_DEFAULT_SIZE,
    fill: resolvePaint(source.fill ?? (definition.isHollow ? 'none' : source.color), {
      ...paintEnv,
      irPath: [...fieldPath, 'fill'],
    }),
    ...resolveGraphicOpacity(source.opacity),
    fillRule: source.fillRule,
    shadow: resolveDropShadow(source.shadow, theme.tokens, [...fieldPath, 'shadow']),
    blendMode: source.blendMode,
    stroke: resolvePaint(source.stroke ?? (definition.isHollow ? source.color : 'none'), {
      ...paintEnv,
      irPath: [...fieldPath, 'stroke'],
    }),
    dashPattern: source.dashPattern,
    dashOffset: source.dashOffset,
    lineCap: source.lineCap,
    lineJoin: source.lineJoin,
    strokeWidth: resolvedStrokeWidth,
  };
  const baseSize = definition.baseSize ?? 10;
  const resolvedLength = mark.length * mark.scale;
  const resolvedWidth = mark.width * mark.scale;
  if (!Number.isFinite(resolvedLength) || !Number.isFinite(resolvedWidth))
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Mark '${definition.name}' resolved length/width is non-finite (length × scale overflowed).`,
    );
  const anchor: IRPosition = definition.anchor ?? [baseSize / 2, baseSize / 2];
  return { definition, mark, geometry: { baseSize, resolvedLength, resolvedWidth, anchor } };
};
