import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import type { PathLabelPosition } from '../../schemas';
import { createTextBlockResolver } from '../text';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveSpacingToken } from '../theme-tokens';
import type {
  CanonicalPathLabel,
  CanonicalPathLabelPlacement,
  PathLabelColorSource,
  PathLabelGeometryOptions,
  PathResolveContext,
} from './types';

const DEFAULT_LABEL_POSITION_MODE = 'step' as const;

const LABEL_POSITION: Record<PathLabelPosition, number> = {
  'at-start': 0,
  'very-near-start': 0.125,
  'near-start': 0.25,
  midway: 0.5,
  'near-end': 0.75,
  'very-near-end': 0.875,
  'at-end': 1,
};

/** 路径标签放置解析的附加选项 */
export type PathLabelPlacementOptions = Readonly<{
  /** 当前全局规范化主题（用于展开 `$spacing.*` Token） */
  theme?: CanonicalTheme;
  /** 标签所在 IR 路径（用于错误定位） */
  fieldPath?: PropertyPath;
}>;

/** 内部规范化路径标签所需的文本解析器与主题上下文 */
export type PathLabelCanonicalizeContext = Readonly<{
  canAutomaticallyInterrupt: boolean;
  resolveText: ReturnType<typeof createLabelTextResolver>;
  theme: CanonicalTheme;
}>;

/**
 * 将路径标签位置关键字或数值折算为沿线比例
 */
export const pathLabelPositionRatioOf = (position?: PathLabelPosition | number): number =>
  position === undefined ? 0.5 : typeof position === 'number' ? position : LABEL_POSITION[position];

/** 一次复制补齐标签几何字段并物化间距 Token，同时保留调用方携带的文本与外观类型 */
export const canonicalizeLabelPlacement = <TLabel extends PathLabelGeometryOptions>(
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
export const createLabelTextResolver = (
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

/** 补齐宿主字段，使用路径继承上下文分别构造标签文本 */
export const canonicalizeLabel = (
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
  const fieldPath = context.irPath ?? ['label'];
  return canonicalizeLabel(
    label,
    {
      canAutomaticallyInterrupt,
      resolveText: createLabelTextResolver({ ...context, irPath: fieldPath, theme }),
      theme,
    },
    fieldPath,
  );
};
