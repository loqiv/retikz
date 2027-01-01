import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRPath } from '../../schemas';
import { DEFAULT_SMOOTH_TENSION, PathPositionMode } from '../../schemas';
import { DEFAULT_BEND_ANGLE } from '../../shared/geometry';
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
import { resolvePathDecorations } from './provider';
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

type PathCanonicalizeContext = Readonly<{
  canAutomaticallyInterrupt: boolean;
  resolveContext: PathResolveContext;
  theme: CanonicalTheme;
  irPath: PropertyPath;
  resolveText: () => ReturnType<typeof createLabelTextResolver>;
}>;

/** 判断 Path 是否带有可见填充 */
const hasPathFill = (path: PathColorSource): boolean => path.style?.fill !== undefined && path.style.fill !== 'none';

/** 有填充的路径不允许标签显式断线 */
const assertPathLabelInterruption = (label: PathLabelColorSource, labelPath: PropertyPath): void => {
  if (label.interrupt === true) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Path label interruption at ${formatPropertyPath(labelPath)}.interrupt cannot be used on a filled path.`,
    );
  }
};

/** 检查路径和步骤标签是否满足断线条件 */
const assertPathLabelInterruptionPolicy = (path: PathColorSource, irPath: PropertyPath): void => {
  if (path.label !== undefined) {
    if (Array.isArray(path.label)) {
      for (const [index, label] of path.label.entries()) {
        assertPathLabelInterruption(label, [...irPath, 'label', index]);
      }
    } else {
      assertPathLabelInterruption(path.label, [...irPath, 'label']);
    }
  }

  const steps = path.children;
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    if ('label' in step && step.label !== undefined) {
      assertPathLabelInterruption(step.label, [...irPath, 'children', index, 'label']);
    }
  }
};

const hasNumericCornerRadius = (
  step: Extract<StepColorSource, { kind: 'rectangle' }>,
): step is Extract<CanonicalPathStep, { kind: 'rectangle' }> =>
  step.cornerRadius === undefined || typeof step.cornerRadius === 'number';

const hasNoStepLabel = <TStep extends StepColorSource & { label?: PathLabelColorSource }>(
  step: TStep,
): step is TStep & { label?: never } => step.label === undefined;

/** 为路径步骤及其标签补齐静态默认值并物化矩形步骤圆角 Token，保留目标引用供后续解析 */
const canonicalizeStep = (
  step: StepColorSource,
  index: number,
  context: PathCanonicalizeContext,
): CanonicalPathStep => {
  const { canAutomaticallyInterrupt, theme, irPath } = context;
  if (step.kind === 'move' || step.kind === 'cycle') return step;
  if (step.kind === 'rectangle') {
    if (hasNumericCornerRadius(step)) return step;
    const cornerRadius = step.cornerRadius;
    if (cornerRadius === undefined || typeof cornerRadius === 'number') return { ...step, cornerRadius };
    return {
      ...step,
      cornerRadius: resolveRadiusToken(cornerRadius, theme.tokens.radius, [
        ...irPath,
        'children',
        index,
        'cornerRadius',
      ]),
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
        if (hasNoStepLabel(step) && step.fraction !== undefined) return { ...step, fraction: step.fraction };
        return { ...step, label, fraction: step.fraction ?? 0.5 };
      case '-|':
      case '|-':
        return hasNoStepLabel(step) ? step : { ...step, label };
    }
  }

  if (step.kind === 'smooth') {
    if (hasNoStepLabel(step) && step.tension !== undefined) return { ...step, tension: step.tension };
    return { ...step, label, tension: step.tension ?? DEFAULT_SMOOTH_TENSION };
  }
  if (step.kind === 'bend') {
    if ('outAngle' in step || 'inAngle' in step) return hasNoStepLabel(step) ? step : { ...step, label };
    if (hasNoStepLabel(step) && step.bendDirection !== undefined && step.bendAngle !== undefined) {
      return { ...step, bendDirection: step.bendDirection, bendAngle: step.bendAngle };
    }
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

  return hasNoStepLabel(step) ? step : { ...step, label };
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
  const { canAutomaticallyInterrupt, resolveContext: context, theme, irPath } = canonicalizeContext;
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

  let canonicalChildren: Array<CanonicalPathStep> | undefined;
  for (let index = 0; index < children.length; index += 1) {
    const step = children[index];
    const canonical = canonicalizeStep(step, index, stepContext);
    if (canonical !== step && canonicalChildren === undefined) {
      canonicalChildren = children.slice(0, index) as Array<CanonicalPathStep>;
    }
    canonicalChildren?.push(canonical);
  }

  return {
    ...source,
    ...visual,
    ...(resolvedCornerRadius === undefined ? {} : { cornerRadius: resolvedCornerRadius }),
    ...(resolvedStrokeWidth === undefined ? {} : { strokeWidth: resolvedStrokeWidth }),
    ...(resolvedAnimations === undefined ? {} : { animations: resolvedAnimations }),
    fillRule: visual.fillRule ?? 'nonzero',
    dashPattern: visual.dashPattern ?? [],
    dashOffset: visual.dashOffset ?? 0,
    lineCap: visual.lineCap ?? 'butt',
    lineJoin: visual.lineJoin ?? 'miter',
    blendMode: visual.blendMode ?? 'normal',
    opacity: 1,
    fillOpacity: 1,
    strokeOpacity: 1,
    ...resolveGraphicOpacity(opacity),
    children: canonicalChildren ?? (children as Array<CanonicalPathStep>),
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

/** 合并路径样式与默认值，解析颜色、绘制资源、箭头与沿线标记 */
export const resolvePath = (path: IRPath, context: PathResolveContext): PathResolution => {
  const theme = context.theme ?? DEFAULT_CANONICAL_THEME;
  const irPath = context.irPath ?? [];
  if (!Array.isArray(path.children)) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `Path at ${formatPropertyPath([...irPath, 'children'])} must provide a steps array.`,
    );
  }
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
  const canAutomaticallyInterrupt = !hasPathFill(colorsResolved);
  if (!canAutomaticallyInterrupt) assertPathLabelInterruptionPolicy(colorsResolved, irPath);
  const canonicalPath = canonicalizePath(colorsResolved, {
    canAutomaticallyInterrupt,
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
  const resolved: CanonicalPath = {
    ...canonicalPath,
    ...(classes === undefined ? {} : { classes }),
    fill: fill ?? 'none',
    stroke: stroke ?? 'currentColor',
    strokeWidth: canonicalPath.strokeWidth ?? 1,
  };
  return {
    irPath,
    ...(Array.isArray(colorsResolved.label) ? { isHostLabelArray: true } : {}),
    canonicalPath: resolved,
    ...resolvePathDecorations(resolved, { ...context, theme }),
  };
};
