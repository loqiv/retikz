import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRMarkStyle, IRPathBase, IRPathLabel, IRStep, PathLabelPosition } from '../../schemas';
import { BendAngleSchema, BuiltinPath, SmoothTensionSchema, StrokePathSchema, PathPositionMode } from '../../schemas';
import type { PlainCssColorValue } from '../../shared';
import { resolveAnimations } from '../animation';
import { resolveStructuredPaint } from '../resource';
import {
  assertClassValue,
  dedupeClassNames,
  mergeMergedStyleDefaults,
  mergePathStyle,
  resolveContextualColor,
  resolveContextualPaintValue,
  resolveDropShadow,
  resolveGraphicOpacity,
  resolvePathClassDefaults,
} from '../style';
import { createTextBlockResolver, resolveTextLineColors } from '../text';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveColorToken, resolveRadiusToken, resolveSpacingToken, resolveStrokeToken } from '../theme-tokens';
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
const DEFAULT_MARK_POSITION_MODE = PathPositionMode.Length;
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

/** 一次复制补齐标签几何字段并物化间距 Token，同时保留调用方携带的文本与外观类型 */
const canonicalizeLabelPlacement = <TLabel extends PathLabelGeometryOptions>(
  label: TLabel,
  canAutomaticallyInterrupt: boolean,
  theme: CanonicalTheme,
  fieldPath: PropertyPath,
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
    distance:
      label.distance === undefined
        ? theme.tokens.spacing.sm
        : resolveSpacingToken(label.distance, theme.tokens.spacing, [...fieldPath, 'distance']),
    keepUpright: label.keepUpright ?? true,
    interrupt: label.interrupt ?? (canAutomaticallyInterrupt && side === 'center'),
    gap:
      label.gap === undefined
        ? theme.tokens.spacing.sm
        : resolveSpacingToken(label.gap, theme.tokens.spacing, [...fieldPath, 'gap']),
  };
};

/** 路径标签放置解析的附加选项 */
export type PathLabelPlacementOptions = Readonly<{
  /** 当前全局规范化主题（用于展开 `$spacing.*` Token） */
  theme?: CanonicalTheme;
  /** 标签所在 IR 路径（用于错误定位） */
  fieldPath?: PropertyPath;
}>;

/**
 * 将路径标签位置简写换算为归一化比例，并补齐方向、距离、正立翻转和断线配置
 * @param label 路径标签几何与放置配置
 * @param canAutomaticallyInterrupt 宿主路径是否允许 `side: 'center'` 自动断线
 * @param options 可选主题与字段路径上下文
 * @returns 规范化后的路径标签放置配置
 * @throws `distance` 或 `gap` 引用了非法 `$spacing.*` Token 时抛出 `RetikzCoreError`
 */
export const resolvePathLabelPlacement = (
  label: PathLabelGeometryOptions,
  canAutomaticallyInterrupt: boolean,
  options?: PathLabelPlacementOptions,
): CanonicalPathLabelPlacement =>
  canonicalizeLabelPlacement(
    label,
    canAutomaticallyInterrupt,
    options?.theme ?? DEFAULT_CANONICAL_THEME,
    options?.fieldPath ?? ['label'],
  );

/** 构造同一路径所有标签共用的只读文本上下文 */
const createLabelTextResolver = (
  context: Pick<PathResolveContext, 'isInlineMathEnabled' | 'warn' | 'irPath'> & Readonly<{ theme: CanonicalTheme }>,
) => {
  const fontTokens = context.theme.tokens.font;
  const rootFontSize = fontTokens.size;
  return createTextBlockResolver({
    isInlineMathEnabled: context.isInlineMathEnabled,
    warn: context.warn,
    rootFontSize,
    inheritedFont: { size: rootFontSize },
    fontTokens,
    lineHeightFactor: fontTokens.lineHeight,
    fieldPath: context.irPath,
  });
};

type PathCanonicalizeContext = Readonly<{
  canAutomaticallyInterrupt: boolean;
  isStrokeEnabled: boolean;
  resolveContext: PathResolveContext;
  theme: CanonicalTheme;
  irPath: PropertyPath;
  resolveText: () => ReturnType<typeof createLabelTextResolver>;
}>;

type PathLabelCanonicalizeContext = Readonly<{
  canAutomaticallyInterrupt: boolean;
  resolveText: ReturnType<typeof createLabelTextResolver>;
  theme: CanonicalTheme;
}>;

/** 补齐宿主字段，使用路径继承上下文分别构造标签文本 */
const canonicalizeLabel = (
  label: PathLabelColorSource,
  context: PathLabelCanonicalizeContext,
  fieldPath: PropertyPath,
): CanonicalPathLabel => {
  const { text, font, textColor, textAlign, lineHeight, textWrap, textOverflow, maxTextWidth, ...host } = label;
  return Object.assign(canonicalizeLabelPlacement(host, context.canAutomaticallyInterrupt, context.theme, fieldPath), {
    text: context.resolveText({ text, font, textColor, textAlign, lineHeight, textWrap, textOverflow, maxTextWidth }),
  });
};

/** 为已解析颜色的标签补齐放置与断线默认值 */
export const resolvePathLabelContent = (
  label: PathLabelColorSource,
  canAutomaticallyInterrupt: boolean,
  context: Pick<PathResolveContext, 'isInlineMathEnabled' | 'warn' | 'theme' | 'irPath'>,
): CanonicalPathLabel => {
  const theme = context.theme ?? DEFAULT_CANONICAL_THEME;
  return canonicalizeLabel(
    label,
    {
      canAutomaticallyInterrupt,
      resolveText: createLabelTextResolver({ ...context, theme }),
      theme,
    },
    context.irPath ?? ['label'],
  );
};

/** 为路径步骤及其标签补齐静态默认值并物化矩形步骤圆角 Token，保留目标引用供后续解析 */
const canonicalizeStep = (
  step: StepColorSource,
  index: number,
  context: PathCanonicalizeContext,
): CanonicalPathStep => {
  const { canAutomaticallyInterrupt, theme, irPath } = context;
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
    step.label === undefined
      ? undefined
      : canonicalizeLabel(step.label, { canAutomaticallyInterrupt, resolveText: context.resolveText(), theme }, [
          ...irPath,
          'children',
          index,
          'label',
        ]);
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
  canonicalizeContext: Omit<PathCanonicalizeContext, 'resolveText'>,
): Omit<CanonicalPath, 'fill' | 'stroke' | 'strokeWidth'> & {
  fill?: string | NonNullable<PathColorSource['style']>['fill'];
  stroke?: string | NonNullable<PathColorSource['style']>['stroke'];
  strokeWidth?: number;
} => {
  const { canAutomaticallyInterrupt, isStrokeEnabled, resolveContext: context, theme, irPath } = canonicalizeContext;
  let cachedTextResolver: ReturnType<typeof createLabelTextResolver> | undefined;
  const resolveText = () => (cachedTextResolver ??= createLabelTextResolver({ ...context, theme, irPath }));
  const stepContext: PathCanonicalizeContext = { ...canonicalizeContext, resolveText };
  const { class: _class, style, cornerRadius, animations, ...source } = path;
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
    isStrokeEnabled,
    opacity: 1,
    fillOpacity: 1,
    strokeOpacity: 1,
    ...resolveGraphicOpacity(opacity),
    children: children?.map((step, index) => canonicalizeStep(step, index, stepContext)),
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
        : Array.isArray(pathLabel)
          ? pathLabel.map((label, index) =>
              canonicalizeLabel(label, { canAutomaticallyInterrupt, resolveText: resolveText(), theme }, [
                ...irPath,
                'label',
                index,
              ]),
            )
          : [
              canonicalizeLabel(pathLabel, { canAutomaticallyInterrupt, resolveText: resolveText(), theme }, [
                ...irPath,
                'label',
              ]),
            ],
    shadow:
      style?.shadow === undefined || style.shadow === 'none'
        ? undefined
        : resolveDropShadow(style.shadow, theme.tokens, [...irPath, 'style', 'shadow']),
  };
};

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

type StepLabelColorContext = Readonly<{
  resolveLabelMaster: (label: IRPathLabel, labelPath: PropertyPath) => PlainCssColorValue | undefined;
  theme: CanonicalTheme;
  irPath: PropertyPath;
}>;

/** 解析路径步骤已有标签的文字与片段颜色 */
const resolveStepLabelColors = (step: IRStep, index: number, context: StepLabelColorContext): StepColorSource => {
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
    const color =
      (textColor as PlainCssColorValue | undefined) ??
      context.resolveLabelMaster(label, [...context.irPath, 'children', index, 'label']);
    return {
      ...step,
      label: { ...placement, text, ...(color === undefined ? {} : { textColor: color }) },
    };
  }

  const labelPath: PropertyPath = [...context.irPath, 'children', index, 'label'];
  return {
    ...step,
    label: resolvePathLabelColors(label, context.resolveLabelMaster(label, labelPath), context.theme, labelPath),
  };
};

type MarkColorContext = Readonly<{
  masterColor: PlainCssColorValue | undefined;
  inheritMasterColor: boolean;
  theme: CanonicalTheme;
}>;

/** 解析标记主色及依赖它的填充、描边颜色 */
const resolveMarkColors = (
  mark: IRMarkStyle,
  colorContext: MarkColorContext,
  fieldPath: PropertyPath,
): MarkColorSource => {
  const { masterColor, inheritMasterColor, theme } = colorContext;
  const { color, fill, stroke, ...source } = mark;
  const resolvedColor =
    color === undefined
      ? inheritMasterColor
        ? masterColor
        : undefined
      : resolveContextualColor(color, {
          masterColor,
          theme,
          fieldPath: [...fieldPath, 'color'],
        });
  const tintMaster = resolvedColor ?? masterColor;

  return {
    ...source,
    ...(stroke === undefined
      ? {}
      : {
          stroke: resolveContextualPaintValue(stroke, {
            masterColor: tintMaster,
            theme,
            fieldPath: [...fieldPath, 'stroke'],
          }),
        }),
    ...(resolvedColor === undefined ? {} : { color: resolvedColor }),
    ...(fill === undefined
      ? {}
      : {
          fill: resolveContextualPaintValue(fill, {
            masterColor: tintMaster,
            theme,
            fieldPath: [...fieldPath, 'fill'],
          }),
        }),
  };
};

type PathContextualColorContext = Readonly<{
  theme: CanonicalTheme;
  irPath: PropertyPath;
  labelDefaultColor: string | undefined;
  hasInstanceColor: boolean;
}>;

/** 解析路径、标签、箭头及沿线标记中的颜色 Token 与数值权重 */
const resolvePathContextualColors = (path: IRPathBase, context: PathContextualColorContext): PathColorSource => {
  const { theme, irPath, labelDefaultColor, hasInstanceColor } = context;
  const { style, children, label, marks, arrow, ...source } = path;
  const { color, fill, stroke, ...visual } = style ?? {};
  const masterColor =
    color === undefined ? undefined : resolveColorToken(color, theme.tokens, [...irPath, 'style', 'color']);
  const inheritMasterColor = hasInstanceColor || stroke === undefined;
  const markColorContext: MarkColorContext = { masterColor, inheritMasterColor, theme };
  let cachedDefaultLabelMaster: PlainCssColorValue | undefined;
  let hasResolvedDefaultLabelMaster = false;
  const resolveLabelMaster = (item: IRPathLabel, labelPath: PropertyPath): PlainCssColorValue | undefined => {
    if (labelDefaultColor === undefined) return masterColor;
    if (item.textColor !== undefined && typeof item.textColor !== 'number') return masterColor;
    if (!hasResolvedDefaultLabelMaster) {
      cachedDefaultLabelMaster = resolveColorToken(labelDefaultColor, theme.tokens, [...labelPath, 'textColor']);
      hasResolvedDefaultLabelMaster = true;
    }
    return cachedDefaultLabelMaster;
  };
  const resolvedHostLabel =
    label === undefined
      ? undefined
      : Array.isArray(label)
        ? label.map((item, index) => {
            const labelPath: PropertyPath = [...irPath, 'label', index];
            return resolvePathLabelColors(item, resolveLabelMaster(item, labelPath), theme, labelPath);
          })
        : (() => {
            const labelPath: PropertyPath = [...irPath, 'label'];
            return resolvePathLabelColors(label, resolveLabelMaster(label, labelPath), theme, labelPath);
          })();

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
                    ...resolveMarkColors(arrow.start, markColorContext, [...irPath, 'arrow', 'start']),
                    endpointOverlap: arrow.start.endpointOverlap,
                  },
                }),
            ...(arrow.end === undefined
              ? {}
              : {
                  end: {
                    ...resolveMarkColors(arrow.end, markColorContext, [...irPath, 'arrow', 'end']),
                    endpointOverlap: arrow.end.endpointOverlap,
                  },
                }),
          },
        }),
    style: {
      ...visual,
      ...(masterColor === undefined ? {} : { color: masterColor }),
      ...(fill === undefined
        ? {}
        : {
            fill: resolveContextualPaintValue(fill, {
              masterColor,
              theme,
              fieldPath: [...irPath, 'style', 'fill'],
            }),
          }),
      ...(stroke === undefined
        ? masterColor === undefined
          ? {}
          : { stroke: masterColor }
        : {
            stroke: resolveContextualPaintValue(stroke, {
              masterColor,
              theme,
              fieldPath: [...irPath, 'style', 'stroke'],
            }),
          }),
    },
    ...(children === undefined
      ? {}
      : {
          children: children.map((step, index) =>
            resolveStepLabelColors(step, index, { resolveLabelMaster, theme, irPath }),
          ),
        }),
    ...(resolvedHostLabel === undefined ? {} : { label: resolvedHostLabel }),
    ...(marks === undefined
      ? {}
      : {
          marks: marks.map((item, index) => ({
            ...resolveMarkColors(item, markColorContext, [...irPath, 'marks', index]),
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
  const irPath = context.irPath ?? [];
  if (path.class !== undefined) assertClassValue(path.class, [...irPath, 'class']);
  const classDefaults = resolvePathClassDefaults(path.class, theme.classes);
  const effectiveDefaults =
    classDefaults.path === undefined
      ? (context.scopeDefaults ?? theme.defaults)
      : mergeMergedStyleDefaults(context.scopeDefaults ?? theme.defaults, classDefaults);
  const styled = mergePathStyle(path, effectiveDefaults);
  const labelDefaultColor = effectiveDefaults.path?.label?.color;
  const hasInstanceColor = path.style?.color !== undefined || classDefaults.path?.style.color !== undefined;
  const isStrokeEnabled =
    styled.style?.stroke === 'none'
      ? false
      : (styled.kind ?? BuiltinPath.Stroke) === BuiltinPath.Stroke
        ? styled.style?.stroke !== undefined ||
          styled.style?.color !== undefined ||
          styled.style?.strokeWidth !== undefined
        : styled.style?.stroke !== undefined ||
          path.style?.strokeWidth !== undefined ||
          classDefaults.path?.style.strokeWidth !== undefined;
  const colorContext: PathContextualColorContext = { theme, irPath, labelDefaultColor, hasInstanceColor };
  const colorsResolved = resolvePathContextualColors(styled, colorContext);
  const canAutomaticallyInterrupt = isBuiltinStrokePath(colorsResolved) && !hasPathFill(colorsResolved);
  assertPathEndpointOverlapHost(colorsResolved, irPath);
  if (!canAutomaticallyInterrupt) assertPathLabelInterruptionPolicy(colorsResolved, irPath);
  const pathDefinition = resolvePathDefinition(colorsResolved, context.pathRegistry, irPath);
  const providerColorsResolved =
    pathDefinition.definition.schema === StrokePathSchema
      ? colorsResolved
      : resolvePathContextualColors(pathDefinition.path, colorContext);
  const canonicalPath = canonicalizePath(providerColorsResolved, {
    canAutomaticallyInterrupt,
    isStrokeEnabled,
    resolveContext: context,
    theme,
    irPath,
  });
  const paintContext = {
    patternRegistry: context.patternRegistry,
    round: context.round,
    theme,
    irPath,
  };
  const fill = resolveStructuredPaint(canonicalPath.fill, paintContext, 'fill');
  const stroke = resolveStructuredPaint(canonicalPath.stroke, paintContext, 'stroke');

  const classes = dedupeClassNames(path.class);
  const result: PathResolution = {
    irPath,
    ...(Array.isArray(providerColorsResolved.label) ? { isHostLabelArray: true } : {}),
    canonicalPath: {
      ...canonicalPath,
      ...(classes === undefined ? {} : { classes }),
      kind: pathDefinition.kind,
      fill,
      stroke,
      strokeWidth: canonicalPath.strokeWidth ?? 1,
    },
    ...(pathDefinition.kind === BuiltinPath.Stroke
      ? {}
      : {
          ...(effectiveDefaults.path?.label === undefined ? {} : { labelDefaults: effectiveDefaults.path.label }),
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
  const hasTheme = (value: PathResolveContext): value is PathResolveContext & Readonly<{ theme: CanonicalTheme }> =>
    value.theme !== undefined;
  return pathDefinition.kind !== BuiltinPath.Stroke
    ? result
    : resolveStrokePathProviders(result, hasTheme(context) ? context : { ...context, theme });
};
