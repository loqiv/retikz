import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRMarkStyle, IRPaintValue, IRPathBase, IRPathLabel, IRStep, PathLabelPosition } from '../../schemas';
import {
  BendAngleSchema,
  BuiltinPath,
  SmoothTensionSchema,
  StrokePathSchema,
  PathPositionMode,
  PathMarkPlacementSchema,
} from '../../schemas';
import type { CanonicalTheme, PlainCssColorValue } from '../../shared';
import { resolveAnimations } from '../animation';
import { resolvePaint } from '../resource';
import { mergePathStyle, resolveContextualColor, resolveDropShadow, resolveGraphicOpacity } from '../style';
import { createTextBlockResolver, resolveTextLineColors } from '../text';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveColorToken, resolveRadiusToken, resolveStrokeToken } from '../theme-tokens';
import { resolvePathDefinition, resolveStrokePathProviders } from './provider';
import type {
  CanonicalPath,
  CanonicalPathLabel,
  CanonicalPathLabelPlacement,
  CanonicalPathStep,
  MarkColorSource,
  PathColorSource,
  PathLabelColorSource,
  PathLabelGeometryOptions,
  PathResolution,
  PathResolveContext,
  StepColorSource,
} from './types';

const DEFAULT_LABEL_POSITION_MODE = PathPositionMode.Step;
const DEFAULT_MARK_POSITION_MODE = PathMarkPlacementSchema.shape.positionMode.unwrap().parse(undefined);
const DEFAULT_SMOOTH_TENSION = SmoothTensionSchema.parse(undefined);
const DEFAULT_BEND_ANGLE = BendAngleSchema.parse(undefined);

const LABEL_POSITION: Record<PathLabelPosition, number> = {
  'at-start': 0,
  'very-near-start': 0.125,
  'near-start': 0.25,
  midway: 0.5,
  'near-end': 0.75,
  'very-near-end': 0.875,
  'at-end': 1,
};

/**
 * 将路径标签位置关键字或数值折算为沿线比例
 */
export const pathLabelPositionRatioOf = (position?: PathLabelPosition | number): number =>
  position === undefined ? 0.5 : typeof position === 'number' ? position : LABEL_POSITION[position];

/** 判断 Path 是否为内置 Stroke 宿主 */
const isBuiltinStrokePath = (path: PathColorSource): boolean =>
  (path.kind ?? BuiltinPath.Stroke) === BuiltinPath.Stroke;

/** 判断 Path 是否带有可见填充 */
const hasPathFill = (path: PathColorSource): boolean => path.style?.fill !== undefined && path.style.fill !== 'none';

/** 检查标签断线配置：显式设置仅限内置 Stroke 路径，开启时要求路径无填充 */
const assertPathLabelInterruption = (
  label: PathLabelColorSource,
  path: PathColorSource,
  labelPath: PropertyPath,
): void => {
  if (label.interrupt === undefined) return;
  if (!isBuiltinStrokePath(path)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Path label interruption at ${formatPropertyPath(labelPath)}.interrupt is only supported by an unfilled built-in Stroke path.`,
    );
  }

  if (label.interrupt && hasPathFill(path)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Path label interruption at ${formatPropertyPath(labelPath)}.interrupt cannot be used on a filled Stroke path.`,
    );
  }
};

/** 检查路径和步骤标签是否满足断线条件 */
const assertPathLabelInterruptionPolicy = (path: PathColorSource, irPath: PropertyPath): void => {
  if (path.label !== undefined) {
    if (Array.isArray(path.label)) {
      for (const [index, label] of path.label.entries()) {
        assertPathLabelInterruption(label, path, [...irPath, 'label', index]);
      }
    } else {
      assertPathLabelInterruption(path.label, path, [...irPath, 'label']);
    }
  }

  const steps = path.children ?? [];
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    if ('label' in step && step.label?.interrupt !== undefined) {
      assertPathLabelInterruption(step.label, path, [...irPath, 'children', index, 'label']);
    }
  }
};

/** 检查端点箭头重叠配置是否用于内置 Stroke 路径 */
const assertPathEndpointOverlapHost = (path: PathColorSource, irPath: PropertyPath): void => {
  if (isBuiltinStrokePath(path)) return;

  for (const [index, placement] of Object.entries(path.arrow ?? {})) {
    if (placement.endpointOverlap === undefined) continue;

    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Path endpoint arrow overlap at ${formatPropertyPath(irPath)}.arrow.${index}.endpointOverlap is only supported by a built-in Stroke path.`,
    );
  }
};

/** 一次复制补齐标签几何字段，并保留调用方携带的文本与外观类型 */
const canonicalizeLabelPlacement = <TLabel extends PathLabelGeometryOptions>(
  label: TLabel,
  canAutomaticallyInterrupt: boolean,
): Omit<TLabel, 'position' | 'side' | 'distance' | 'keepUpright' | 'interrupt' | 'gap'> &
  CanonicalPathLabelPlacement => {
  const side = label.side ?? (label.sloped === true ? 'center' : 'top');
  const positionMode = label.positionMode ?? DEFAULT_LABEL_POSITION_MODE;
  return {
    ...label,
    positionMode,
    positionGeometry: label.positionGeometry ?? (positionMode === 'step' ? 'original' : 'rounded'),
    position: pathLabelPositionRatioOf(label.position),
    side,
    distance: label.distance ?? 4,
    keepUpright: label.keepUpright ?? true,
    interrupt: label.interrupt ?? (canAutomaticallyInterrupt && side === 'center'),
    gap: label.gap ?? 4,
  };
};

/** 将路径标签位置简写换算为归一化比例，并补齐方向、距离、正立翻转和断线配置 */
export const resolvePathLabelPlacement = (
  label: PathLabelGeometryOptions,
  canAutomaticallyInterrupt: boolean,
): CanonicalPathLabelPlacement => canonicalizeLabelPlacement(label, canAutomaticallyInterrupt);

/** 构造同一路径所有标签共用的只读文本上下文 */
const createLabelTextResolver = (
  context: Pick<PathResolveContext, 'rootFontSize' | 'isInlineMathEnabled' | 'warn' | 'theme' | 'irPath'>,
) => {
  const fontTokens = (context.theme ?? DEFAULT_CANONICAL_THEME).tokens.font;
  return createTextBlockResolver({
    ...context,
    inheritedFont: { size: context.rootFontSize },
    fontTokens,
    lineHeightFactor: fontTokens.lineHeight,
    fieldPath: context.irPath,
  });
};

/** 补齐宿主字段，使用路径继承上下文分别构造标签文本 */
const canonicalizeLabel = (
  label: PathLabelColorSource,
  canAutomaticallyInterrupt: boolean,
  resolveText: ReturnType<typeof createLabelTextResolver>,
): CanonicalPathLabel => {
  const { text, font, textColor, textAlign, lineHeight, textWrap, textOverflow, maxTextWidth, ...host } = label;
  return Object.assign(canonicalizeLabelPlacement(host, canAutomaticallyInterrupt), {
    text: resolveText({ text, font, textColor, textAlign, lineHeight, textWrap, textOverflow, maxTextWidth }),
  });
};

/** 为已解析颜色的标签补齐放置与断线默认值 */
export const resolvePathLabelContent = (
  label: PathLabelColorSource,
  canAutomaticallyInterrupt: boolean,
  context: Pick<PathResolveContext, 'rootFontSize' | 'isInlineMathEnabled' | 'warn' | 'theme' | 'irPath'>,
): CanonicalPathLabel => canonicalizeLabel(label, canAutomaticallyInterrupt, createLabelTextResolver(context));

/** 为路径步骤及其标签补齐静态默认值并物化矩形步骤圆角 Token，保留目标引用供后续解析 */
const canonicalizeStep = (
  step: StepColorSource,
  canAutomaticallyInterrupt: boolean,
  resolveText: ReturnType<typeof createLabelTextResolver>,
  theme: CanonicalTheme,
  irPath: PropertyPath,
  index: number,
): CanonicalPathStep => {
  if (step.kind === 'move' || step.kind === 'cycle') return step;
  if (step.kind === 'rectangle') {
    if (step.cornerRadius === undefined) return { ...step, cornerRadius: undefined };
    return {
      ...step,
      cornerRadius:
        typeof step.cornerRadius === 'number'
          ? step.cornerRadius
          : resolveRadiusToken(step.cornerRadius, theme.tokens.radius, [...irPath, 'children', index, 'cornerRadius']),
    };
  }

  const label =
    step.label === undefined ? undefined : canonicalizeLabel(step.label, canAutomaticallyInterrupt, resolveText);
  if (step.kind === 'fold') {
    switch (step.via) {
      case '-|-':
      case '|-|':
        return { ...step, label, fraction: step.fraction ?? 0.5 };
      case '-|':
      case '|-':
        return { ...step, label };
    }
  }

  if (step.kind === 'smooth') return { ...step, label, tension: step.tension ?? DEFAULT_SMOOTH_TENSION };
  if (step.kind === 'bend') {
    if ('outAngle' in step || 'inAngle' in step) return { ...step, label };
    return {
      ...step,
      label,
      bendDirection: step.bendDirection ?? 'left',
      bendAngle: step.bendAngle ?? DEFAULT_BEND_ANGLE,
    };
  }

  if (step.kind === 'circlePath' || step.kind === 'ellipsePath') {
    const raw = step as { startAngle?: number; endAngle?: number; closed?: string };
    const hasStart = raw.startAngle !== undefined;
    const hasEnd = raw.endAngle !== undefined;
    if (hasStart !== hasEnd) {
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Resolve,
        `${step.kind} requires both startAngle and endAngle for a partial arc.`,
      );
    }
    if ('startAngle' in step && hasStart) {
      if (raw.closed === 'closed') {
        throw new RetikzCoreError(
          RetikzCoreErrorCode.Resolve,
          `Partial ${step.kind} cannot use closed: 'closed'; use 'chord', 'open', or 'sector'.`,
        );
      }
      return { ...step, label, closed: step.closed ?? 'chord' };
    }
    if (raw.closed !== undefined && raw.closed !== 'closed') {
      throw new RetikzCoreError(RetikzCoreErrorCode.Resolve, `Full ${step.kind} only supports closed: 'closed'.`);
    }
    return { ...step, label, closed: 'closed' };
  }

  return { ...step, label };
};

/** 合入路径样式并展开步骤、标签、圆角、线宽与阴影 Token 默认值，填充和描边资源随后解析 */
const canonicalizePath = (
  path: PathColorSource,
  canAutomaticallyInterrupt: boolean,
  context: PathResolveContext,
  theme: CanonicalTheme,
  irPath: PropertyPath,
): Omit<CanonicalPath, 'fill' | 'stroke' | 'strokeWidth'> & {
  fill?: string | NonNullable<PathColorSource['style']>['fill'];
  stroke?: string | NonNullable<PathColorSource['style']>['stroke'];
  strokeWidth?: number;
} => {
  const resolveText = createLabelTextResolver({ ...context, theme, irPath });
  const { style, cornerRadius, animations, ...source } = path;
  const { children, label: pathLabel, marks } = source;
  const { opacity, strokeWidth, ...visual } = style ?? {};
  const resolvedCornerRadius =
    cornerRadius === undefined
      ? undefined
      : typeof cornerRadius === 'number'
        ? cornerRadius
        : resolveRadiusToken(cornerRadius, theme.tokens.radius, [...irPath, 'cornerRadius']);
  const resolvedStrokeWidth =
    strokeWidth === undefined
      ? undefined
      : typeof strokeWidth === 'number'
        ? strokeWidth
        : resolveStrokeToken(strokeWidth, theme.tokens.stroke, [...irPath, 'style', 'strokeWidth']);
  const resolvedAnimations = resolveAnimations(animations, {
    target: 'element',
    irPath,
    tokens: theme.tokens,
    onWarn: warning => context.warn?.(warning.code, warning.message),
  });

  return {
    ...source,
    ...visual,
    ...(resolvedCornerRadius === undefined ? {} : { cornerRadius: resolvedCornerRadius }),
    ...(resolvedStrokeWidth === undefined ? {} : { strokeWidth: resolvedStrokeWidth }),
    ...(resolvedAnimations === undefined ? {} : { animations: resolvedAnimations }),
    kind: source.kind ?? BuiltinPath.Stroke,
    fillRule: visual.fillRule ?? 'nonzero',
    dashPattern: visual.dashPattern ?? [],
    dashOffset: visual.dashOffset ?? 0,
    lineCap: visual.lineCap ?? 'butt',
    lineJoin: visual.lineJoin ?? 'miter',
    blendMode: visual.blendMode ?? 'normal',
    isStrokeEnabled: visual.stroke !== undefined || strokeWidth !== undefined,
    opacity: 1,
    fillOpacity: 1,
    strokeOpacity: 1,
    ...resolveGraphicOpacity(opacity),
    children: children?.map((step, index) =>
      canonicalizeStep(step, canAutomaticallyInterrupt, resolveText, theme, irPath, index),
    ),
    marks: marks?.map(mark => {
      const positionMode = mark.positionMode ?? DEFAULT_MARK_POSITION_MODE;
      return {
        ...mark,
        positionMode,
        positionGeometry: mark.positionGeometry ?? (positionMode === 'step' ? 'original' : 'rounded'),
      };
    }),
    label:
      pathLabel === undefined
        ? undefined
        : (Array.isArray(pathLabel) ? pathLabel : [pathLabel]).map(label =>
            canonicalizeLabel(label, canAutomaticallyInterrupt, resolveText),
          ),
    shadow: resolveDropShadow(style?.shadow, theme.tokens, [...irPath, 'style', 'shadow']),
  };
};

/** 将字符串颜色 Token 或数值颜色权重解析为最终颜色，复杂绘制资源留交 resolvePaint */
const resolvePathPaint = (
  value: IRPaintValue | undefined,
  masterColor: PlainCssColorValue | undefined,
  theme: CanonicalTheme,
  fieldPath: PropertyPath,
): PlainCssColorValue | Exclude<IRPaintValue, string | number> | undefined =>
  typeof value === 'number' || typeof value === 'string'
    ? resolveContextualColor(value, { masterColor, theme, fieldPath })
    : value;

/** 确定路径标签的文字主色，并据此解析行级与片段颜色 */
export const resolvePathLabelColors = (
  label: IRPathLabel,
  masterColor: PlainCssColorValue | undefined,
  theme: CanonicalTheme,
  fieldPath: PropertyPath,
): PathLabelColorSource => {
  const { textColor, text, ...source } = label;
  const resolvedTextColor =
    textColor === undefined
      ? masterColor
      : resolveContextualColor(textColor, {
          masterColor,
          theme,
          fieldPath: [...fieldPath, 'textColor'],
        });
  const textMaster = resolvedTextColor ?? masterColor;

  return {
    ...source,
    ...(resolvedTextColor === undefined ? {} : { textColor: resolvedTextColor }),
    text: Array.isArray(text)
      ? text.map((line, index) => resolveTextLineColors(line, textMaster, theme, [...fieldPath, 'text', index]))
      : text,
  };
};

/** 解析路径步骤已有标签的文字与片段颜色 */
const resolveStepLabelColors = (
  step: IRStep,
  masterColor: PlainCssColorValue | undefined,
  theme: CanonicalTheme,
  irPath: PropertyPath,
  index: number,
): StepColorSource => {
  if (!('label' in step)) return step as StepColorSource;

  const label = step.label;
  if (label === undefined) {
    const { label: _label, ...source } = step;
    return source;
  }

  // 字符串文本且文字色为非 `$token` 的普通字符串时直接走快路径，否则进入完整 Token/混色解析
  if (
    typeof label.text === 'string' &&
    typeof label.textColor !== 'number' &&
    !(typeof label.textColor === 'string' && label.textColor.trimStart().startsWith('$'))
  ) {
    const { textColor, text, ...placement } = label;
    const color = (textColor as PlainCssColorValue | undefined) ?? masterColor;
    return {
      ...step,
      label: { ...placement, text, ...(color === undefined ? {} : { textColor: color }) },
    };
  }

  return {
    ...step,
    label: resolvePathLabelColors(label, masterColor, theme, [...irPath, 'children', index, 'label']),
  };
};

/** 解析标记主色及依赖它的填充、描边颜色 */
const resolveMarkColors = (
  mark: IRMarkStyle,
  masterColor: PlainCssColorValue | undefined,
  theme: CanonicalTheme,
  fieldPath: PropertyPath,
): MarkColorSource => {
  const { color, fill, stroke, ...source } = mark;
  const resolvedColor =
    color === undefined
      ? masterColor
      : resolveContextualColor(color, {
          masterColor,
          theme,
          fieldPath: [...fieldPath, 'color'],
        });

  return {
    ...source,
    ...(stroke === undefined
      ? {}
      : {
          stroke:
            typeof stroke === 'object'
              ? stroke
              : resolveContextualColor(stroke, {
                  masterColor: resolvedColor,
                  theme,
                  fieldPath: [...fieldPath, 'stroke'],
                }),
        }),
    ...(resolvedColor === undefined ? {} : { color: resolvedColor }),
    ...(fill === undefined
      ? {}
      : {
          fill:
            typeof fill === 'object'
              ? fill
              : resolveContextualColor(fill, {
                  masterColor: resolvedColor,
                  theme,
                  fieldPath: [...fieldPath, 'fill'],
                }),
        }),
  };
};

/** 解析路径、标签、箭头及沿线标记中的颜色 Token 与数值权重 */
const resolvePathContextualColors = (
  path: IRPathBase,
  theme: CanonicalTheme,
  irPath: PropertyPath,
  labelMasterColor: string | undefined,
): PathColorSource => {
  const { style, children, label, marks, arrow, ...source } = path;
  const { color, fill, stroke, ...visual } = style ?? {};
  const masterColor =
    color === undefined ? undefined : resolveColorToken(color, theme.tokens, [...irPath, 'style', 'color']);
  const resolvedLabelMaster =
    labelMasterColor === undefined
      ? masterColor
      : resolveColorToken(labelMasterColor, theme.tokens, [...irPath, 'label', 'color']);
  const resolvedHostLabel =
    label === undefined
      ? undefined
      : Array.isArray(label)
        ? label.map((item, index) =>
            resolvePathLabelColors(item, resolvedLabelMaster, theme, [...irPath, 'label', index]),
          )
        : resolvePathLabelColors(label, resolvedLabelMaster, theme, [...irPath, 'label']);

  return {
    ...source,
    ...(arrow === undefined
      ? {}
      : {
          arrow: {
            ...(arrow.start === undefined
              ? {}
              : {
                  start: {
                    ...resolveMarkColors(arrow.start, masterColor, theme, [...irPath, 'arrow', 'start']),
                    endpointOverlap: arrow.start.endpointOverlap,
                  },
                }),
            ...(arrow.end === undefined
              ? {}
              : {
                  end: {
                    ...resolveMarkColors(arrow.end, masterColor, theme, [...irPath, 'arrow', 'end']),
                    endpointOverlap: arrow.end.endpointOverlap,
                  },
                }),
          },
        }),
    style: {
      ...visual,
      ...(masterColor === undefined ? {} : { color: masterColor }),
      ...(fill === undefined ? {} : { fill: resolvePathPaint(fill, masterColor, theme, [...irPath, 'style', 'fill']) }),
      ...(stroke === undefined && masterColor === undefined
        ? {}
        : {
            stroke: resolvePathPaint(stroke ?? masterColor, masterColor, theme, [...irPath, 'style', 'stroke']),
          }),
    },
    ...(children === undefined
      ? {}
      : {
          children: children.map((step, index) =>
            resolveStepLabelColors(step, resolvedLabelMaster, theme, irPath, index),
          ),
        }),
    ...(resolvedHostLabel === undefined ? {} : { label: resolvedHostLabel }),
    ...(marks === undefined
      ? {}
      : {
          marks: marks.map((item, index) => ({
            ...resolveMarkColors(item, masterColor, theme, [...irPath, 'marks', index]),
            position: item.position,
            rotate: item.rotate,
            positionMode: item.positionMode,
            positionGeometry: item.positionGeometry,
          })),
        }),
  };
};

/**
 * 解析路径默认配置、定义与颜色，得到待绑定目标的路径
 * @description 补齐静态默认值与绘制配置，内置 Stroke 同时绑定箭头与标记；自定义路径仅在请求描边能力时绑定
 */
export const resolvePath = (path: IRPathBase, context: PathResolveContext): PathResolution => {
  const theme = context.theme ?? DEFAULT_CANONICAL_THEME;
  const styled = context.scopeDefaults === undefined ? path : mergePathStyle(path, context.scopeDefaults);
  const irPath = context.irPath ?? [];
  const labelDefault = context.scopeDefaults?.path?.label ?? {};
  const labelMasterColor = labelDefault.color ?? styled.style?.color;
  const colorsResolved = resolvePathContextualColors(styled, theme, irPath, labelMasterColor);
  const canAutomaticallyInterrupt = isBuiltinStrokePath(colorsResolved) && !hasPathFill(colorsResolved);
  assertPathEndpointOverlapHost(colorsResolved, irPath);
  if (!canAutomaticallyInterrupt) assertPathLabelInterruptionPolicy(colorsResolved, irPath);
  const pathDefinition = resolvePathDefinition(colorsResolved, context.pathRegistry, irPath);
  const providerColorsResolved =
    pathDefinition.definition.schema === StrokePathSchema
      ? colorsResolved
      : resolvePathContextualColors(pathDefinition.path, theme, irPath, labelMasterColor);
  const canonicalPath = canonicalizePath(providerColorsResolved, canAutomaticallyInterrupt, context, theme, irPath);
  const fill =
    canonicalPath.fill === undefined || typeof canonicalPath.fill === 'string'
      ? canonicalPath.fill
      : resolvePaint(canonicalPath.fill, {
          theme,
          patternRegistry: context.patternRegistry,
          round: context.round,
          irPath: [...irPath, 'style', 'fill'],
        });
  const stroke =
    canonicalPath.stroke === undefined || typeof canonicalPath.stroke === 'string'
      ? canonicalPath.stroke
      : resolvePaint(canonicalPath.stroke, {
          theme,
          patternRegistry: context.patternRegistry,
          round: context.round,
          irPath: [...irPath, 'style', 'stroke'],
        });

  const result: PathResolution = {
    irPath,
    ...(Array.isArray(providerColorsResolved.label) ? { isHostLabelArray: true } : {}),
    canonicalPath: {
      ...canonicalPath,
      kind: pathDefinition.kind,
      fill,
      stroke,
      strokeWidth: canonicalPath.strokeWidth ?? 1,
    },
    ...(pathDefinition.kind === BuiltinPath.Stroke
      ? {}
      : {
          definitionPath: (() => {
            const {
              style: _style,
              children: _children,
              marks: _marks,
              label: _label,
              animations: _animations,
              cornerRadius: _cornerRadius,
              ...source
            } = providerColorsResolved;
            return {
              ...source,
              kind: pathDefinition.kind,
              ...(canonicalPath.cornerRadius === undefined ? {} : { cornerRadius: canonicalPath.cornerRadius }),
              ...(canonicalPath.animations === undefined ? {} : { animations: canonicalPath.animations }),
              ...(canonicalPath.children === undefined ? {} : { children: canonicalPath.children }),
              ...(canonicalPath.marks === undefined ? {} : { marks: canonicalPath.marks }),
              ...(canonicalPath.label === undefined ? {} : { label: canonicalPath.label }),
            };
          })(),
        }),
    definition: pathDefinition.definition,
  };
  return pathDefinition.kind !== BuiltinPath.Stroke
    ? result
    : resolveStrokePathProviders(result, { ...context, theme });
};
