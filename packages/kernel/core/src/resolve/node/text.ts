import type { PropertyPath, ParsedCssColor } from '@retikz/foundation';
import { parseStaticCssColor } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import type { IRNode, IRNodeLabel, IRNodeLabelDefault } from '../../schemas';
import { NodeLabelPlacement, NodeTextColor } from '../../schemas';
import { resolvePaint } from '../resource';
import {
  mergeNodeLabelDefaults,
  resolveContextualColor,
  resolveContextualPaintValue,
  resolveDropShadow,
  resolveGraphicOpacity,
} from '../style';
import type { TextLineColorSource } from '../text';
import { DEFAULT_BOUNDARY_LABEL, resolveTextLineColors } from '../text';
import { resolveColorToken, resolveSpacingToken, resolveStrokeToken } from '../theme-tokens';
import type {
  NodePrimaryColorSource,
  NodeColorSource,
  NodeLabelColorSource,
  CanonicalNodeLabelPin,
  NodeLabelPlacementSource,
  NodeLabelPrimaryColorSource,
  NodeResolveContext,
} from './types';

/** 判断节点正文是否需要继承节点文字色或消费其作为数值混色主色 */
const bodyInheritsNodeTextColor = (text: IRNode['text']): boolean => {
  if (text === undefined) return false;
  if (typeof text === 'string') return true;
  return text.some(line => {
    if (typeof line === 'string') return true;
    if ('segments' in line) {
      return (
        typeof line.fill === 'number' ||
        line.segments.some(
          segment => (segment.fill === undefined && line.fill === undefined) || typeof segment.fill === 'number',
        )
      );
    }
    return line.fill === undefined || typeof line.fill === 'number';
  });
};

/** 判断正文、标签或引线中是否仍有内容需要节点文字色 */
const hasNodeTextColorConsumer = (
  node: NodePrimaryColorSource,
  defaultLabelTextColor: IRNodeLabelDefault['textColor'],
): boolean => {
  if (bodyInheritsNodeTextColor(node.text)) return true;
  if (node.label === undefined) return false;

  const labels = Array.isArray(node.label) ? node.label : [node.label];

  return labels.some(label => {
    if (label.textColor !== undefined || defaultLabelTextColor !== undefined) {
      return false;
    }

    const textInherits = bodyInheritsNodeTextColor(label.text);
    const pinInherits =
      label.pin === true ||
      (typeof label.pin === 'object' && (label.pin.stroke === undefined || typeof label.pin.stroke === 'number'));

    return textInherits || pinInherits;
  });
};

/** 报告自动对比色无法计算的原因，并返回主题主前景色 */
const fallbackTextColor = (reason: string, fallback: string, warn: (code: string, message: string) => void): string => {
  warn(
    'TEXT_AUTO_CONTRAST_UNRESOLVED',
    `Cannot resolve Node auto-contrast text color: ${reason}; using fallback '${fallback}'`,
  );

  return fallback;
};

/** 把 sRGB 通道转换为线性光通道 */
const linearizeSrgb = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** 按 WCAG 相对亮度选择对比度更高的黑色或白色，相等时选择黑色 */
const contrastingBlackOrWhite = (color: ParsedCssColor): '#000000' | '#ffffff' => {
  const luminance = 0.2126 * linearizeSrgb(color.r) + 0.7152 * linearizeSrgb(color.g) + 0.0722 * linearizeSrgb(color.b);
  const blackContrast = (luminance + 0.05) / 0.05;
  const whiteContrast = 1.05 / (luminance + 0.05);
  return blackContrast >= whiteContrast ? '#000000' : '#ffffff';
};

/** 将节点的 auto-contrast 文字色解析为高对比度黑或白；仅对不透明纯色填充生效，其余警告回退主题主前景色，无消费者时移除该配置 */
export const resolveNodeTextColor = <TNode extends NodePrimaryColorSource>(
  node: TNode,
  defaultLabelTextColor: IRNodeLabelDefault['textColor'],
  warn: (code: string, message: string) => void,
  fallbackColor: string,
): TNode => {
  if (node.style?.textColor !== NodeTextColor.Contrast) return node;

  if (!hasNodeTextColorConsumer(node, defaultLabelTextColor)) {
    const style = { ...node.style };
    delete style.textColor;
    const resolved = { ...node, style };

    return resolved;
  }

  const fill = node.style.fill;
  if (fill === undefined) {
    return {
      ...node,
      style: {
        ...node.style,
        textColor: fallbackTextColor('fill is missing, so the background is unknown', fallbackColor, warn),
      },
    };
  }

  if (typeof fill !== 'string') {
    return {
      ...node,
      style: {
        ...node.style,
        textColor: fallbackTextColor(`unsupported fill paint kind '${fill.kind}'`, fallbackColor, warn),
      },
    };
  }

  const parsedFill = parseStaticCssColor(fill);
  if (!parsedFill) {
    return {
      ...node,
      style: { ...node.style, textColor: fallbackTextColor(`unsupported fill '${fill}'`, fallbackColor, warn) },
    };
  }

  const effectiveAlpha = parsedFill.a * (resolveGraphicOpacity(node.style.opacity).fillOpacity ?? 1);
  if (effectiveAlpha !== 1) {
    return {
      ...node,
      style: {
        ...node.style,
        textColor: fallbackTextColor(`effective fill '${fill}' is not opaque`, fallbackColor, warn),
      },
    };
  }

  return {
    ...node,
    style: { ...node.style, textColor: contrastingBlackOrWhite(parsedFill) },
  };
};

/** 展开正文单字符串为单行数组 */
export const expandNodeText = (text: NodeColorSource['text']): Array<TextLineColorSource> | undefined =>
  text === undefined ? undefined : typeof text === 'string' ? [text] : text;

/** 用标签默认配置补齐单个标签并物化距离 Token，内部放置时忽略引线配置 */
const expandNodeLabel = (
  label: IRNodeLabel,
  labelDefault: IRNodeLabelDefault,
  theme: CanonicalTheme,
  labelPath: PropertyPath,
): NodeLabelPlacementSource => {
  const { color, ...configuration } = mergeNodeLabelDefaults(labelDefault, label);
  const distance =
    configuration.distance === undefined
      ? theme.tokens.spacing.lg
      : resolveSpacingToken(configuration.distance, theme.tokens.spacing, [...labelPath, 'distance']);
  const normalized: NodeLabelPlacementSource = {
    ...configuration,
    text: label.text,
    align: configuration.align ?? DEFAULT_BOUNDARY_LABEL.align,
    position:
      configuration.position === undefined
        ? 'top'
        : typeof configuration.position === 'object'
          ? { ...configuration.position, fraction: configuration.position.fraction ?? 0.5 }
          : configuration.position,
    placement: configuration.placement ?? DEFAULT_BOUNDARY_LABEL.placement,
    distance,
  };
  if (normalized.textColor === undefined && color !== undefined) normalized.textColor = color;
  if (normalized.placement === NodeLabelPlacement.Inside) normalized.pin = undefined;

  return normalized;
};

/** 展开单标签与标签数组为等价数组写法 */
export const expandNodeLabels = (
  label: IRNode['label'],
  labelDefault: IRNodeLabelDefault,
  theme: CanonicalTheme,
  irPath: PropertyPath,
): Array<NodeLabelPlacementSource> | undefined =>
  label === undefined
    ? undefined
    : Array.isArray(label)
      ? label.map((item, index) => expandNodeLabel(item, labelDefault, theme, [...irPath, 'label', index]))
      : [expandNodeLabel(label, labelDefault, theme, [...irPath, 'label'])];

type NodeDependentColorContext = Pick<NodeResolveContext, 'patternRegistry' | 'round' | 'irPath'> &
  Readonly<{ theme: CanonicalTheme }>;

type NodeLabelColorContext = Readonly<{
  rawDefaultLabelColor: IRNodeLabelDefault['color'];
  nodeMasterColor: string | undefined;
  inheritedTextColor: string | undefined;
  resolveContext: NodeDependentColorContext;
}>;

/** 解析节点标签的文字主色、行内片段颜色与引线绘制配置 */
const resolveNodeLabelColors = (
  label: NodeLabelPlacementSource,
  colorContext: NodeLabelColorContext,
  fieldPath: PropertyPath,
): NodeLabelColorSource => {
  const { rawDefaultLabelColor, nodeMasterColor, inheritedTextColor, resolveContext: context } = colorContext;
  const { theme } = context;
  const { textColor, text, pin, ...source } = label;
  const labelMasterColor =
    typeof textColor === 'number' && rawDefaultLabelColor !== undefined
      ? resolveColorToken(rawDefaultLabelColor, theme.tokens, [...fieldPath, 'textColor'])
      : nodeMasterColor;
  const resolvedTextColor =
    textColor === undefined
      ? inheritedTextColor
      : resolveContextualColor(textColor, {
          masterColor: labelMasterColor,
          theme,
          fieldPath: [...fieldPath, 'textColor'],
        });
  const textMaster = resolvedTextColor ?? inheritedTextColor;
  let resolvedPin: boolean | CanonicalNodeLabelPin | undefined;
  if (typeof pin === 'object') {
    const { stroke, strokeWidth, shadow, ...pinSource } = pin;
    resolvedPin = {
      ...pinSource,
      strokeWidth:
        strokeWidth === undefined
          ? theme.tokens.stroke.normal
          : resolveStrokeToken(strokeWidth, theme.tokens.stroke, [...fieldPath, 'pin', 'strokeWidth']),
      shadow: resolveDropShadow(shadow, theme.tokens, [...fieldPath, 'pin', 'shadow']),
      ...(stroke === undefined
        ? {}
        : {
            stroke: resolvePaint(
              resolveContextualPaintValue(stroke, {
                masterColor: textMaster,
                theme,
                fieldPath: [...fieldPath, 'pin', 'stroke'],
              }),
              {
                patternRegistry: context.patternRegistry,
                theme,
                round: context.round,
                irPath: [...fieldPath, 'pin', 'stroke'],
              },
            ),
          }),
    };
  } else if (pin === true) {
    resolvedPin = { strokeWidth: theme.tokens.stroke.normal };
  } else {
    resolvedPin = pin;
  }

  return {
    ...source,
    ...(resolvedTextColor === undefined ? {} : { textColor: resolvedTextColor }),
    text:
      typeof text === 'string'
        ? text
        : text.map((line, index) => resolveTextLineColors(line, textMaster, theme, [...fieldPath, 'text', index])),
    ...(resolvedPin === undefined ? {} : { pin: resolvedPin }),
  };
};

/** 用自动对比色计算后的文字主色，解析正文、标签片段和引线的数值颜色 */
export const resolveNodeDependentColors = (
  node: NodeLabelPrimaryColorSource,
  defaultLabelColor: IRNodeLabelDefault['color'],
  context: NodeDependentColorContext,
  labelWasArray: boolean,
): NodeColorSource => {
  const { theme } = context;
  const { text, label, ...source } = node;
  const { style } = source;
  const textMaster = style?.textColor;

  return {
    ...source,
    ...(text === undefined
      ? {}
      : {
          text:
            typeof text === 'string'
              ? text
              : text.map((line, index) =>
                  resolveTextLineColors(line, textMaster, theme, [...context.irPath, 'text', index]),
                ),
        }),
    ...(label === undefined
      ? {}
      : {
          label: label.map((item, index) =>
            resolveNodeLabelColors(
              item,
              {
                rawDefaultLabelColor: defaultLabelColor,
                nodeMasterColor: style?.color,
                inheritedTextColor: textMaster,
                resolveContext: context,
              },
              labelWasArray ? [...context.irPath, 'label', index] : [...context.irPath, 'label'],
            ),
          ),
        }),
  };
};
