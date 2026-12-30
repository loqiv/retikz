import { formatPropertyPath } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';
import type { BoundsInsets } from '@retikz/math';

import type { CanonicalTheme, MergedStyleDefaults } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { IRAxisScale, IRBoxSize, IRNode } from '../../schemas';
import { NodeSchema, NodeTextColor } from '../../schemas';
import { resolveAnimations } from '../animation';
import { resolvePosition } from '../position';
import { resolveStructuredPaint } from '../resource';
import { resolveBoxSpacing } from '../spacing';
import {
  assertClassValue,
  dedupeClassNames,
  resolveNodeClassDefaults,
  resolveGraphicOpacity,
  resolveContextualColor,
  resolveContextualPaintValue,
  resolveDashPattern,
  resolveDefaultPositionDistance,
  resolveDropShadow,
  mergeNodeStyle,
} from '../style';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveColorToken, resolveStrokeToken } from '../theme-tokens';
import { resolveNodeBoundary } from './boundary';
import { resolveNodeContent } from './content';
import { resolveNodeShape } from './shape';
import { expandNodeText, expandNodeLabels, resolveNodeDependentColors, resolveNodeTextColor } from './text';
import type {
  CanonicalNode,
  NodeResolveContext,
  NodeColorSource,
  NodeLabelSource,
  NodeLabelPrimaryColorSource,
} from './types';

/** 将节点缩放展开为 x、y 两轴系数，未指定时为 1 */
const expandAxisScale = (value: number | IRAxisScale | undefined): { x: number; y: number } => {
  if (typeof value === 'number') return { x: value, y: value };

  const base = value?.default ?? 1;

  return {
    x: value?.x ?? base,
    y: value?.y ?? base,
  };
};

/** 将最小尺寸展开为宽和高，未指定时为 0 */
const expandBoxSize = (value: number | IRBoxSize | undefined): { width: number; height: number } => {
  if (typeof value === 'number') return { width: value, height: value };

  const base = value?.default ?? 0;

  return {
    width: value?.width ?? base,
    height: value?.height ?? base,
  };
};

const DEFAULT_NODE_POSITION = NodeSchema.shape.position.parse(undefined);

/** 展开节点简写与默认值，将样式、布局字段与 Token 合入节点结果，绘制资源随后解析 */
const expandNodeFields = (node: NodeColorSource, theme: CanonicalTheme, irPath: PropertyPath) => {
  const { style, layout, ...structure } = node;
  const { scale, text, label, rotate } = structure;
  const { dashed, dotted, opacity, ...visual } = style ?? {};
  const source = { ...structure, ...visual, ...resolveGraphicOpacity(opacity), ...layout };
  const resolvedStrokeWidth =
    source.strokeWidth === undefined
      ? undefined
      : resolveStrokeToken(source.strokeWidth, theme.tokens.stroke, [...irPath, 'style', 'strokeWidth']);

  return {
    ...source,
    position: source.position ?? DEFAULT_NODE_POSITION,
    padding: resolveBoxSpacing(source.padding, theme.tokens.spacing.md, theme.tokens.spacing, [
      ...irPath,
      'layout',
      'padding',
    ]),
    margin:
      typeof source.margin === 'number'
        ? { top: source.margin, right: source.margin, bottom: source.margin, left: source.margin }
        : resolveBoxSpacing(source.margin, 0, theme.tokens.spacing, [...irPath, 'layout', 'margin']),
    minimumSize: expandBoxSize(source.minimumSize),
    scale: expandAxisScale(scale),
    text: expandNodeText(text),
    label,
    textAlign: source.textAlign ?? ('middle' as const),
    rotate: rotate ?? 0,
    strokeWidth: resolvedStrokeWidth,
    dashPattern: resolveDashPattern(source.dashPattern, dashed, dotted),
    shadow:
      source.shadow === undefined || source.shadow === 'none'
        ? undefined
        : resolveDropShadow(source.shadow, theme.tokens, [...irPath, 'style', 'shadow']),
  };
};

/** 节点颜色解析使用的全局主题与错误定位信息 */
type NodeColorContext = Readonly<{
  /** 当前全局规范化主题 */
  theme: CanonicalTheme;
  /** 当前节点的 IR 路径 */
  irPath: PropertyPath;
}>;

/** 先解析节点主色、填充、描边和文字的颜色 Token 与数值权重，供后续自动对比色计算使用 */
const resolveNodePrimaryColors = (node: NodeLabelSource, context: NodeColorContext): NodeLabelPrimaryColorSource => {
  const { style, ...source } = node;
  const { color, fill, stroke, textColor, ...visual } = style ?? {};
  const resolvedMasterColor =
    color === undefined
      ? undefined
      : resolveColorToken(color, context.theme.tokens, [...context.irPath, 'style', 'color']);
  const resolvedTextColor =
    textColor === undefined
      ? undefined
      : textColor === NodeTextColor.Contrast
        ? NodeTextColor.Contrast
        : resolveContextualColor(textColor, {
            masterColor: resolvedMasterColor,
            theme: context.theme,
            fieldPath: [...context.irPath, 'style', 'textColor'],
          });

  return {
    ...source,
    style: {
      ...visual,
      ...(resolvedMasterColor === undefined ? {} : { color: resolvedMasterColor }),
      ...(fill === undefined
        ? {}
        : {
            fill: resolveContextualPaintValue(fill, {
              masterColor: resolvedMasterColor,
              theme: context.theme,
              fieldPath: [...context.irPath, 'style', 'fill'],
            }),
          }),
      ...(stroke === undefined
        ? {}
        : {
            stroke: resolveContextualPaintValue(stroke, {
              masterColor: resolvedMasterColor,
              theme: context.theme,
              fieldPath: [...context.irPath, 'style', 'stroke'],
            }),
          }),
      ...(resolvedTextColor === undefined ? {} : { textColor: resolvedTextColor }),
    },
  };
};

/**
 * 为节点解析及增量依赖判定提供同一份含实例类的默认值
 * @param node 节点的类声明
 * @param context 全局主题及已合入祖先的有效默认值
 * @returns 应用行内字段之前的有效默认配置
 */
export const resolveEffectiveNodeDefaults = (
  node: Pick<IRNode, 'class'>,
  context: Pick<NodeResolveContext, 'scopeDefaults' | 'theme'>,
): MergedStyleDefaults => {
  const theme = context.theme ?? DEFAULT_CANONICAL_THEME;
  return resolveNodeClassDefaults(node.class, theme.classes, context.scopeDefaults ?? theme.defaults);
};

/**
 * 合并节点默认配置并解析正文、标签、颜色、形状、连接面和绘制资源，得到待布局的节点
 * @description 补齐静态默认值、展开简写并完成输入尺寸缩放；位置引用、文本测量与最终尺寸由布局阶段处理
 */
export const resolveNode = (source: IRNode, context: NodeResolveContext): CanonicalNode => {
  const theme = context.theme ?? DEFAULT_CANONICAL_THEME;
  if (source.class !== undefined) assertClassValue(source.class, [...context.irPath, 'class']);
  const effectiveDefaults = resolveEffectiveNodeDefaults(source, context);
  const mergedNode = mergeNodeStyle(source, effectiveDefaults);
  const mergedLabelDefault = effectiveDefaults.node?.label ?? {};
  const labelWasArray = Array.isArray(mergedNode.label);
  const labelsMaterialized: NodeLabelSource = {
    ...mergedNode,
    label: expandNodeLabels(mergedNode.label, mergedLabelDefault, theme, context.irPath),
  };
  const primaryColorsResolved = resolveNodePrimaryColors(labelsMaterialized, { theme, irPath: context.irPath });
  const contrastResolved = resolveNodeTextColor(
    primaryColorsResolved,
    mergedLabelDefault.textColor,
    context.warn,
    theme.tokens.color.foreground.primary,
  );
  const paintContext = {
    patternRegistry: context.patternRegistry,
    round: context.round,
    theme,
    irPath: context.irPath,
  };
  const dependentColorsResolved = resolveNodeDependentColors(
    contrastResolved,
    mergedLabelDefault.color,
    paintContext,
    labelWasArray,
  );
  const node = expandNodeFields(dependentColorsResolved, theme, context.irPath);
  if (node.width !== undefined && node.width < node.minimumSize.width) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `${formatPropertyPath(context.irPath)}.layout.width must not be smaller than the effective minimum width`,
    );
  }

  const shape = resolveNodeShape({
    node,
    shapeRegistry: context.shapeRegistry,
    scaleX: node.scale.x,
    scaleY: node.scale.y,
    irPath: context.irPath,
    theme,
  });
  const boundary = resolveNodeBoundary(node.boundary, {
    visualDefinition: shape.definition,
    visualParams: shape.params,
    shapeRegistry: context.shapeRegistry,
    boundaryRegistry: context.boundaryRegistry,
    irPath: context.irPath,
    theme,
  });
  const fill = resolveStructuredPaint(node.fill, paintContext, 'fill');
  const stroke = resolveStructuredPaint(node.stroke, paintContext, 'stroke');
  const content = resolveNodeContent(node, {
    isInlineMathEnabled: context.isInlineMathEnabled,
    warn: context.warn,
    irPath: context.irPath,
    theme,
  });
  const { x: scaleX, y: scaleY } = node.scale;

  // 将完整四边间距转换为节点缩放后的有效值
  const scaleSpacing = ({ top, right, bottom, left }: BoundsInsets): BoundsInsets => ({
    top: top * scaleY,
    right: right * scaleX,
    bottom: bottom * scaleY,
    left: left * scaleX,
  });

  const resolvedPosition = Array.isArray(node.position)
    ? node.position
    : 'kind' in node.position
      ? { ...node.position, selfAnchor: node.position.selfAnchor ?? 'center' }
      : 'direction' in node.position
        ? resolvePosition(node.position, {
            positionDistance:
              node.position.distance === undefined
                ? resolveDefaultPositionDistance(effectiveDefaults, theme, [...context.irPath, 'position'])
                : undefined,
            theme,
            fieldPath: [...context.irPath, 'position'],
          })
        : resolvePosition(node.position);

  return {
    id: node.id,
    classes: dedupeClassNames(source.class),
    aliasIds: node.aliasIds ?? [],
    meta: node.meta,
    zIndex: node.zIndex,
    layout: {
      position: resolvedPosition,
      padding: scaleSpacing(node.padding),
      margin: scaleSpacing(node.margin),
      minimumSize: { width: node.minimumSize.width * scaleX, height: node.minimumSize.height * scaleY },
      rotate: node.rotate,
      width: node.width === undefined ? undefined : node.width * scaleX,
    },
    shape,
    boundary,
    style: {
      fill: fill ?? 'transparent',
      stroke: stroke ?? 'currentColor',
      fillRule: node.fillRule,
      fillOpacity: node.fillOpacity ?? 1,
      strokeOpacity: node.strokeOpacity ?? 1,
      opacity: node.opacity ?? 1,
      strokeWidth: node.strokeWidth ?? 1,
      dashPattern: node.dashPattern ?? [],
      dashOffset: node.dashOffset ?? 0,
      lineCap: node.lineCap ?? 'butt',
      lineJoin: node.lineJoin ?? 'miter',
      shadow: node.shadow,
      blendMode: node.blendMode ?? 'normal',
    },
    text: content.text,
    labels: content.label ?? [],
    animations:
      resolveAnimations(node.animations, {
        target: 'element',
        irPath: context.irPath,
        tokens: theme.tokens,
        onWarn: warning => context.warn(warning.code, warning.message, warning.path),
      }) ?? [],
  };
};
