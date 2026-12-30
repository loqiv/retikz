import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRPathBase } from '../../schemas';
import { BendAngleSchema, BuiltinPath, PathPositionMode, SmoothTensionSchema, StrokePathSchema } from '../../schemas';
import { resolveAnimations } from '../animation';
import { resolveStructuredPaint } from '../resource';
import {
  assertClassValue,
  dedupeClassNames,
  hasClassPathChannelColor,
  mergeMergedStyleDefaults,
  mergePathStyle,
  resolveDropShadow,
  resolveGraphicOpacity,
  resolvePathClassDefaults,
} from '../style';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveRadiusToken, resolveStrokeToken } from '../theme-tokens';
import { resolvePathContextualColors } from './color';
import type { PathContextualColorContext } from './color';
import { canonicalizeLabel, createLabelTextResolver } from './label';
import { resolvePathDefinition, resolveStrokePathProviders } from './provider';
import type {
  CanonicalPath,
  CanonicalPathStep,
  PathColorSource,
  PathLabelColorSource,
  PathResolution,
  PathResolveContext,
  StepColorSource,
} from './types';

const DEFAULT_MARK_POSITION_MODE = PathPositionMode.Length;
const DEFAULT_SMOOTH_TENSION = SmoothTensionSchema.parse(undefined);
const DEFAULT_BEND_ANGLE = BendAngleSchema.parse(undefined);

type PathCanonicalizeContext = Readonly<{
  canAutomaticallyInterrupt: boolean;
  isStrokeEnabled: boolean;
  resolveContext: PathResolveContext;
  theme: CanonicalTheme;
  irPath: PropertyPath;
  resolveText: () => ReturnType<typeof createLabelTextResolver>;
}>;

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
  const hasInstanceColor =
    path.style?.color !== undefined ||
    (path.style?.stroke === undefined && hasClassPathChannelColor(effectiveDefaults.path));
  const colorContext: PathContextualColorContext = { theme, irPath, labelDefaultColor, hasInstanceColor };
  const colorsResolved = resolvePathContextualColors(styled, colorContext);
  const isStrokeEnabled =
    colorsResolved.style?.stroke === 'none'
      ? false
      : (styled.kind ?? BuiltinPath.Stroke) === BuiltinPath.Stroke
        ? styled.style?.stroke !== undefined ||
          styled.style?.color !== undefined ||
          styled.style?.strokeWidth !== undefined
        : styled.style?.stroke !== undefined ||
          path.style?.strokeWidth !== undefined ||
          classDefaults.path?.style.strokeWidth !== undefined;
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
