import type { PropertyPath } from '@retikz/foundation';

import type { CanonicalTheme } from '../../contract';
import type { IRMarkStyle, IRPath, IRPathLabel, IRStep } from '../../schemas';
import type { PlainCssColorValue } from '../../shared';
import { resolveContextualColor, resolveContextualPaintValue } from '../style';
import { resolveTextLineColors } from '../text';
import { resolveColorToken } from '../theme-tokens';
import type { MarkColorSource, PathColorSource, PathLabelColorSource, StepColorSource } from './types';

/** 路径颜色解析阶段共享的主题、来源与默认主色上下文 */
export type PathContextualColorContext = Readonly<{
  theme: CanonicalTheme;
  irPath: PropertyPath;
  labelDefaultColor: string | undefined;
  hasInstanceColor: boolean;
}>;

type StepLabelColorContext = Readonly<{
  resolveLabelMaster: (label: IRPathLabel, labelPath: PropertyPath) => PlainCssColorValue | undefined;
  theme: CanonicalTheme;
  irPath: PropertyPath;
}>;

type MarkColorContext = Readonly<{
  masterColor: PlainCssColorValue | undefined;
  inheritMasterColor: boolean;
  theme: CanonicalTheme;
}>;

/** 解析路径步骤已有标签的文字与片段颜色 */
const resolveStepLabelColors = (step: IRStep, index: number, context: StepLabelColorContext): StepColorSource => {
  if (!('label' in step)) return step as StepColorSource;

  const label = step.label;
  if (label === undefined) {
    const { label: _label, ...source } = step;
    return source;
  }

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

/** 确定路径标签的文字主色，并据此解析行级与片段颜色 */
const resolvePathLabelColors = (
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

/** 解析路径、标签、箭头及沿线标记中的颜色 Token 与数值权重 */
export const resolvePathContextualColors = (path: IRPath, context: PathContextualColorContext): PathColorSource => {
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

  const stepColorContext: StepLabelColorContext = { resolveLabelMaster, theme, irPath };
  let resolvedChildren: Array<StepColorSource> | undefined;
  for (let index = 0; index < children.length; index += 1) {
    const step = children[index];
    const resolved = resolveStepLabelColors(step, index, stepColorContext);
    if (resolved !== step && resolvedChildren === undefined) {
      resolvedChildren = children.slice(0, index) as Array<StepColorSource>;
    }
    resolvedChildren?.push(resolved);
  }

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
    children: resolvedChildren ?? (children as Array<StepColorSource>),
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
